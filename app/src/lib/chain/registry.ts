// The jefatura's registry on crew_gate. Validating a request of this visit issues its credential: one signature that
// anchors the validation receipt and publishes the new root (crew_gate.issue anchors inside). Validating a seeded
// certification, or a request whose equipment is off the catalog, only anchors its receipt. Revoking replaces the
// leaf with 0 and publishes the new root in the same call (crew_gate.revoke). The chain is the truth: before
// publishing any root, the visit's tree is checked against current_root and reconciled from the chain (anchored
// receipts and revoked bits), or the call stops. Anyone reads a credential's state from the chain with the issuer,
// the index and the certification's id, which a verify link carries.
import type { AnchorChain } from './anchor';
// @ts-expect-error Node runs these TypeScript files directly.
import { ANCHOR_TIMEOUT_MS, AnchorError, anchorReceipt, isPasskeyCancelled } from './anchor.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { equipoDe } from './catalog.ts';
import type { IssueInput, IssuePlan } from './credential';
// @ts-expect-error Node runs these TypeScript files directly.
import { MOCK_DATE, datesOf, leafOfCredential, leavesWithout, planIssue, requestedInVisit, withIssued } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt } from './receipts.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, fieldToHex } from './tree.ts';
import type { Programa, Visit, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';
import type { CallPort, ContractCall, WalletPort } from './wallet';

export const REGISTRY_TIMEOUT_MS = 60_000;

export type RegistryChain = AnchorChain & {
  /** crew_gate.current_root(issuer), as 64 hex; null when the issuer never issued. */
  currentRoot(issuer: string): Promise<string | null>;
  /** crew_gate.is_revoked(issuer, index). */
  isRevoked(issuer: string, index: number): Promise<boolean>;
};

export type RegistryDeps = {
  store: VisitStore; chain: RegistryChain; wallet: WalletPort & CallPort; crewGate: string;
  timeoutMs?: number; at?: string; random?: (n: number) => Uint8Array;
  /** How long after its send a transaction may still land; TX_VALIDITY_MS by default. */
  txValidityMs?: number;
};

/**
 * The visit's registry and the chain disagree in a way the visit cannot settle by itself: a transaction of this
 * registry is still on its way ('in-flight': try again in a moment), or the chain holds a root the visit cannot
 * rebuild ('mismatch'). Nothing was signed.
 */
export class RegistrySyncError extends Error {
  readonly kind: 'in-flight' | 'mismatch';
  /** What the person can do: try again in a moment, or restart the tour (the only way out of a registry the visit cannot rebuild). */
  readonly exit: 'retry' | 'restart-tour';
  constructor(kind: 'in-flight' | 'mismatch', message: string) {
    super(message);
    this.kind = kind;
    this.exit = kind === 'in-flight' ? 'retry' : 'restart-tour';
    this.name = 'RegistrySyncError';
  }
}

/**
 * How long a sent transaction can still land: the kit rebuilds every call after the passkey signature with a 30 s
 * validity (smart-account-kit tx-ops.js, resimulateAndAssemble), so 30 s from the send plus ledger slack.
 * This allows the device clock to be at most 15 s ahead of the network clock.
 */
export const TX_VALIDITY_MS = 45_000;

const rootHexOf = (leaves: string[]) => (leaves.length ? fieldToHex(buildTree(leaves.map(BigInt)).root) : null);
const conflictingReads = new WeakMap<VisitStore, { registry: string; local: string | null; remote: string | null; count: number }>();

const retrySync = () => new RegistrySyncError('in-flight', 'the registry on the chain is catching up with this visit; try again in a moment');
const restartSync = () => new RegistrySyncError('mismatch', 'the registry on the chain is not the one this visit can rebuild; restart the tour to start a new one');

async function readChain<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    throw new AnchorError('network', 'the network could not be read to check the registry', { cause: e });
  }
}

/**
 * Makes the visit's tree the one on the chain before a new root is published. When current_root(issuer) is the root
 * of the visit's leaves, it confirms the credentials that are present. Otherwise it decides from the chain only what the visit did not see confirmed:
 * a credential whose receipt is not anchored and has no live pending entry never reached the chain and leaves the
 * visit; a revoked bit puts its leaf at 0; a leaf at 0 whose bit is not set and has no live annulment gets its leaf
 * back. A read that contradicts a confirmed issue or annulment is discarded. Two retries allow for ledger lag,
 * and the third reading of the same conflict leads to a restart. A pending entry is live until TX_VALIDITY_MS after its
 * transaction was sent, or while its call may still send. If the roots still differ, it stops with a
 * RegistrySyncError: 'in-flight' (retry) or 'mismatch' (restart the tour). Nothing is saved until every read is done.
 * `waitingFor` is the receipt of a validation being retried: its own transaction in flight does not stop it.
 */
export async function syncWithChain(deps: RegistryDeps, issuer: string, waitingFor?: string): Promise<void> {
  const { store, chain } = deps;
  const onChain = await readChain(chain.currentRoot(issuer));
  const v = loadVisit(store);
  // An annulment that landed after its timeout leaves its pending entry: it goes once its bit is on the chain.
  const landed = new Set<string>();
  for (const p of v.pending) {
    const c = p.kind === 'revoke' ? Object.values(v.credentials).find(x => x.receiptHash === p.receiptHash) : undefined;
    if (c && (await readChain(chain.isRevoked(issuer, c.index)))) landed.add(p.receiptHash!);
  }
  const remove = new Set<string>();
  const zero = new Set<number>();
  const restore = new Map<number, string>();
  const confirm = new Map<string, 'issued' | 'revoked'>();
  let inFlight = false;
  let waiting = false;
  let behind = false;
  const localRoot = rootHexOf(v.leaves);
  const matches = onChain === localRoot;
  if (matches) {
    for (const c of Object.values(v.credentials)) {
      if (!c.confirmed && v.leaves[c.index] === leafOfCredential(c)) confirm.set(c.certificationId, 'issued');
    }
  } else {
    const window = deps.timeoutMs ?? ANCHOR_TIMEOUT_MS;
    const validity = deps.txValidityMs ?? TX_VALIDITY_MS;
    const now = Date.now();
    const live = (kind: 'anchor' | 'revoke', receiptHash: string) => v.pending.some(p => p.kind === kind && p.receiptHash === receiptHash &&
      (p.sentAt !== undefined ? now - p.sentAt < validity : now - p.startedAt < (p.hash ? window : 2 * window)));
    for (const c of Object.values(v.credentials)) {
      if (!(await readChain(chain.isAnchored(issuer, c.receiptHash)))) {
        if (c.confirmed) { behind = true; continue; }
        if (live('anchor', c.receiptHash)) {
          if (c.receiptHash === waitingFor) waiting = true; else inFlight = true;
          continue;
        }
        remove.add(c.certificationId);
        zero.add(c.index);
        continue;
      }
      if (!c.confirmed) confirm.set(c.certificationId, 'issued');
      if (await readChain(chain.isRevoked(issuer, c.index))) {
        zero.add(c.index);
        if (c.confirmed !== 'revoked') confirm.set(c.certificationId, 'revoked');
      } else if (c.confirmed === 'revoked') {
        behind = true;
      } else if (v.leaves[c.index] === '0') {
        if (live('revoke', c.receiptHash)) inFlight = true;
        else restore.set(c.index, leafOfCredential(c));
      }
    }
  }
  if (behind) {
    const registry = `${deps.crewGate}:${issuer}`;
    const prior = conflictingReads.get(store);
    const count = prior?.registry === registry && prior.local === localRoot && prior.remote === onChain ? prior.count + 1 : 1;
    conflictingReads.set(store, { registry, local: localRoot, remote: onChain, count });
    throw count >= 3 ? restartSync() : retrySync();
  }
  conflictingReads.delete(store);
  // Every read is done: apply the decisions to the visit as it is now, keeping what other steps saved meanwhile.
  const latest = loadVisit(store);
  if (JSON.stringify(latest.leaves) !== JSON.stringify(v.leaves) ||
    JSON.stringify(latest.credentials) !== JSON.stringify(v.credentials)) throw retrySync();
  const credentials = { ...latest.credentials };
  for (const id of remove) delete credentials[id];
  for (const [id, state] of confirm) if (credentials[id]) credentials[id] = { ...credentials[id], confirmed: state };
  let leaves = latest.leaves.map((l, i) => (zero.has(i) ? '0' : restore.get(i) ?? l));
  let demoCrew = latest.demoCrew;
  // Nothing of the visit's registry ever reached the chain: it starts over, demo crew included.
  if (!matches && onChain === null && Object.keys(credentials).length === 0 && !inFlight && !waiting) { leaves = []; demoCrew = []; }
  const pending = latest.pending.filter(p => !(p.kind === 'revoke' && landed.has(p.receiptHash!)));
  saveVisit(store, { ...latest, credentials, leaves, demoCrew, pending });
  if (matches || rootHexOf(leaves) === onChain) return;
  if (waiting && !inFlight) return;
  throw inFlight ? retrySync() : restartSync();
}

/** Takes `plan` out of the visit after nothing of it reached the chain, keeping what was saved since. */
function undoIssue(store: VisitStore, plan: IssuePlan, before: Visit) {
  const v = loadVisit(store);
  const credentials = { ...v.credentials };
  delete credentials[plan.credential.certificationId];
  const untouched = JSON.stringify(v.leaves) === JSON.stringify(plan.leaves);
  saveVisit(store, {
    ...v, credentials,
    leaves: untouched ? before.leaves : v.leaves.map((l, i) => (i === plan.index ? '0' : l)),
    demoCrew: untouched ? before.demoCrew : v.demoCrew,
    pending: v.pending.filter(p => !(p.kind === 'anchor' && p.receiptHash === plan.receiptHash && !p.hash)),
  });
}

/** Records that the visit saw this credential's issue or annulment confirmed on the chain. */
function markConfirmed(store: VisitStore, certificationId: string, state: 'issued' | 'revoked') {
  const v = loadVisit(store);
  const c = v.credentials[certificationId];
  if (!c || c.confirmed === 'revoked') return;
  saveVisit(store, { ...v, credentials: { ...v.credentials, [certificationId]: { ...c, confirmed: state } } });
}

const jefaturaWallet = (store: VisitStore) => {
  const w = loadVisit(store).wallets.jefatura;
  if (!w) throw new AnchorError('no-wallet', 'jefatura has no wallet in this visit');
  return w;
};

/**
 * Issues the credential of a request of this visit: checks the visit's tree against the chain (syncWithChain), builds
 * the validation receipt, the leaf and the tree (the visit's credentials and, on the first issue, the two demo crew
 * members), and has the jefatura sign crew_gate.issue, which anchors the receipt and publishes the root. The plan is
 * saved before sending, so a reload or a retry sends the same root and receipt; it is undone when nothing reached
 * the chain, also when a passkey dialog left open past the 60 s cap is dismissed later. Rejects with an AnchorError
 * or a RegistrySyncError. `tx` is null when the receipt was already on the chain and the visit no longer had its
 * transaction.
 */
export async function issueCredential(input: IssueInput, deps: RegistryDeps): Promise<{ tx: string | null; root: string; index: number }> {
  const { store, chain, wallet, crewGate } = deps;
  const w = jefaturaWallet(store);
  await syncWithChain(deps, w.contractId, loadVisit(store).credentials[input.certificationId]?.receiptHash);
  const before = loadVisit(store);
  const plan = planIssue(before, input, w.contractId, deps.at ?? MOCK_DATE, deps.random);
  const fresh = !before.credentials[input.certificationId];
  saveVisit(store, withIssued(loadVisit(store), plan));
  const root = fieldToHex(plan.root);
  const call: ContractCall = { contractId: crewGate, method: 'issue', args: [{ address: w.contractId }, { bytes32: root }, { bytes32: plan.receiptHash }] };
  let sentHash: string | undefined;
  let invoking: Promise<unknown> | undefined;
  try {
    const r = await anchorReceipt('jefatura', plan.receiptHash, {
      store, chain, wallet, timeoutMs: deps.timeoutMs,
      send: onSent => (invoking = wallet.invoke('jefatura', w, call, h => { sentHash = h; onSent(h); })) as Promise<{ txHash: string }>,
    });
    if (r.tx === null && (await readChain(chain.currentRoot(w.contractId))) !== root) {
      throw new RegistrySyncError('mismatch', 'the receipt is on the chain but the registry there is not the one this visit can rebuild');
    }
    markConfirmed(store, input.certificationId, 'issued');
    return { tx: r.tx, root, index: plan.index };
  } catch (e) {
    if (fresh && e instanceof AnchorError) {
      if (e.kind === 'cancelled' || e.kind === 'failed' || e.kind === 'no-wallet') undoIssue(store, plan, before);
      // The 60 s passed with the passkey dialog still open: if it ends without sending, nothing reached the chain.
      else if (e.kind === 'timeout' && !e.sent && invoking) invoking.then(() => {}, () => { if (!sentHash) undoIssue(store, plan, before); });
    }
    throw e;
  }
}

export type Validated =
  | { kind: 'issued'; tx: string | null; root: string; index: number }
  | { kind: 'anchored'; reason: 'seeded' | 'off-catalog'; tx: string | null; receiptHash: string };

/**
 * The jefatura validates a certification: one signature. A request of this visit whose equipment is in the catalog
 * issues its credential; a seeded certification (not requested in this visit) or an equipment off the catalog only
 * anchors the validation receipt, and the result says why, so the screen can say no credential was created.
 */
export async function validateCertification(input: { certificationId: string; equipo: string; programa: Programa }, deps: RegistryDeps): Promise<Validated> {
  const { store, chain, wallet } = deps;
  const w = jefaturaWallet(store);
  const at = deps.at ?? MOCK_DATE;
  const equipo = equipoDe(input.equipo);
  const requested = requestedInVisit(loadVisit(store), input.certificationId);
  if (!requested || equipo === null) {
    const receiptHash = buildStepReceipt({ step: 'validate', certificationId: input.certificationId, signer: w.contractId, at }).hash as string;
    const r = await anchorReceipt('jefatura', receiptHash, { store, chain, wallet, timeoutMs: deps.timeoutMs });
    return { kind: 'anchored', reason: requested ? 'off-catalog' : 'seeded', tx: r.tx, receiptHash };
  }
  const { desde, hasta } = datesOf(at);
  return { kind: 'issued', ...(await issueCredential({ certificationId: input.certificationId, equipo, programa: input.programa, desde, hasta }, deps)) };
}

const revoking = new WeakMap<VisitStore, Map<string, Promise<unknown>>>();

/**
 * Annuls a certification. With a credential of this visit: its leaf becomes 0, and the jefatura signs
 * crew_gate.revoke(issuer, index, new root), which marks the bit and publishes the root in the same call. Without
 * one (a seeded certification): { kind: 'app-only' }, nothing goes to the chain. A credential already revoked on the
 * chain is not sent again: the visit catches up and tx is null. Rejects with an AnchorError.
 */
export function revokeCredential(certificationId: string, deps: RegistryDeps): Promise<{ tx: string | null; root: string } | { kind: 'app-only' }> {
  let byStore = revoking.get(deps.store);
  if (!byStore) revoking.set(deps.store, (byStore = new Map()));
  const running = byStore.get(certificationId) as Promise<{ tx: string | null; root: string } | { kind: 'app-only' }> | undefined;
  if (running) return running;
  const p = revokeOnce(certificationId, deps).finally(() => byStore!.delete(certificationId));
  byStore.set(certificationId, p);
  return p;
}

async function revokeOnce(certificationId: string, deps: RegistryDeps): Promise<{ tx: string | null; root: string } | { kind: 'app-only' }> {
  const { store, chain, crewGate } = deps;
  if (!loadVisit(store).credentials[certificationId]) return { kind: 'app-only' };
  const w = jefaturaWallet(store);
  await syncWithChain(deps, w.contractId);
  const c = loadVisit(store).credentials[certificationId];
  // Its issue never reached the chain: there is nothing to annul there.
  if (!c) return { kind: 'app-only' };
  const leaves = leavesWithout(loadVisit(store), c.index);
  const root = fieldToHex(buildTree(leaves.map(BigInt)).root);
  if ((await readChain(chain.isRevoked(w.contractId, c.index))) && (await readChain(chain.currentRoot(w.contractId))) === root) {
    markConfirmed(store, certificationId, 'revoked');
    return { tx: null, root };
  }
  // Saved before sending, as an issue: a revoke that lands after its timeout is never undone by the next root.
  const started = Date.now();
  const setPending = (hash?: string) => {
    const v = loadVisit(store);
    const others = v.pending.filter(p => !(p.kind === 'revoke' && p.receiptHash === c.receiptHash));
    saveVisit(store, { ...v, leaves: leavesWithout(v, c.index), pending: [...others, { kind: 'revoke', receiptHash: c.receiptHash, startedAt: started, ...(hash ? { hash, sentAt: Date.now() } : {}) }] });
  };
  const undo = () => {
    const v = loadVisit(store);
    saveVisit(store, {
      ...v,
      leaves: v.leaves.map((l, i) => (i === c.index && l === '0' ? leafOfCredential(c) : l)),
      pending: v.pending.filter(p => !(p.kind === 'revoke' && p.receiptHash === c.receiptHash)),
    });
  };
  setPending();
  const call: ContractCall = { contractId: crewGate, method: 'revoke', args: [{ address: w.contractId }, { u32: c.index }, { bytes32: root }] };
  try {
    const tx = await sendAndConfirm(deps, w, call, () => chain.isRevoked(w.contractId, c.index), h => setPending(h), () => undo());
    const v = loadVisit(store);
    saveVisit(store, { ...v, pending: v.pending.filter(p => !(p.kind === 'revoke' && p.receiptHash === c.receiptHash)) });
    markConfirmed(store, certificationId, 'revoked');
    return { tx, root };
  } catch (e) {
    if (e instanceof AnchorError && (e.kind === 'cancelled' || e.kind === 'failed')) undo();
    throw e;
  }
}

/**
 * Signs and sends `call`, and waits for it within the 60 s cap; the same outcomes and errors as anchorReceipt. Resolves
 * with the transaction hash, or null when it FAILED but `isDone` says its effect is on the chain (another transaction
 * did it). `onSent` gets the hash once the network accepted it; `onNothingSentLate` runs when a passkey dialog left
 * open past the cap ends without sending.
 */
async function sendAndConfirm(deps: RegistryDeps, w: { contractId: string; credentialId: string }, call: ContractCall, isDone: () => Promise<boolean>,
  onSent: (txHash: string) => void = () => {}, onNothingSentLate: () => void = () => {}): Promise<string | null> {
  const timeoutMs = deps.timeoutMs ?? REGISTRY_TIMEOUT_MS;
  const started = Date.now();
  let sent: string | undefined;
  let gaveUp = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      gaveUp = true;
      reject(sent
        ? new AnchorError('timeout', 'the network did not confirm the signature within 60 seconds', { sent: true })
        : new AnchorError('timeout', 'no signature was sent within 60 seconds', { sent: false }));
    }, timeoutMs);
  });
  const flow = (async () => {
    let txHash: string;
    try {
      ({ txHash } = await deps.wallet.invoke('jefatura', w, call, h => { sent = h; onSent(h); }));
    } catch (e) {
      if (sent) throw new AnchorError('timeout', 'the signature was sent but its confirmation could not be read', { cause: e, sent: true });
      if (gaveUp) onNothingSentLate();
      const cancelled = isPasskeyCancelled(e);
      throw new AnchorError(cancelled ? 'cancelled' : 'failed', cancelled ? 'the passkey was not used' : 'the signature could not be made or sent', { cause: e });
    }
    let status: string;
    try {
      status = await deps.chain.waitForTransaction(txHash, Math.max(0, timeoutMs - (Date.now() - started)));
    } catch (e) {
      throw new AnchorError('network', 'the signature was sent but the network could not be read to confirm it', { cause: e, sent: true });
    }
    if (status === 'SUCCESS') return txHash;
    if (status === 'FAILED') {
      if (await isDone().catch(() => false)) return null;
      throw new AnchorError('failed', 'the transaction failed on the network', { sent: true });
    }
    throw new AnchorError('timeout', 'the network did not confirm the signature within 60 seconds', { sent: true });
  })();
  flow.catch(() => {});
  try {
    return await Promise.race([flow, cap]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A credential's state on the chain from what a verify link carries: the issuer, the index and the certification's
 * id. 'none' when the issuer never issued, or never anchored the validation receipt of that certification (an
 * invented or foreign id under a real issuer). The chain does not tie an index to a certification: a real
 * certification with another index of the same issuer reads that index's bit; the README declares it.
 */
export async function chainStatus(issuer: string, index: number, chain: Pick<RegistryChain, 'currentRoot' | 'isRevoked' | 'isAnchored'>, certificationId: string, at: string = MOCK_DATE): Promise<'valid' | 'revoked' | 'none' | 'unreachable'> {
  try {
    if ((await chain.currentRoot(issuer)) === null) return 'none';
    const receiptHash = buildStepReceipt({ step: 'validate', certificationId, signer: issuer, at }).hash as string;
    if (!(await chain.isAnchored(issuer, receiptHash))) return 'none';
    return (await chain.isRevoked(issuer, index)) ? 'revoked' : 'valid';
  } catch {
    return 'unreachable';
  }
}

/** The real registry chain: the testnet RPC, read by simulation with a throwaway source account (no key, no fee). */
export function rpcRegistryChain(cfg: { rpcUrl: string; networkPassphrase: string; receiptAnchor: string; crewGate: string }, anchorChain: AnchorChain): RegistryChain {
  async function read(method: string, args: (sdk: typeof import('@stellar/stellar-sdk')) => unknown[]): Promise<unknown> {
    const sdk = await import('@stellar/stellar-sdk');
    const { Account, Contract, Keypair, TransactionBuilder, rpc, scValToNative } = sdk;
    const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee: '100', networkPassphrase: cfg.networkPassphrase })
      .addOperation(new Contract(cfg.crewGate).call(method, ...(args(sdk) as import('@stellar/stellar-sdk').xdr.ScVal[])))
      .setTimeout(30)
      .build();
    const sim = await new rpc.Server(cfg.rpcUrl).simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(`${method}() could not be read: ${sim.error}`);
    return scValToNative(sim.result!.retval);
  }
  return {
    ...anchorChain,
    async currentRoot(issuer) {
      const v = await read('current_root', ({ Address }) => [new Address(issuer).toScVal()]);
      if (v === undefined || v === null) return null;
      return Array.from(v as Uint8Array, b => b.toString(16).padStart(2, '0')).join('');
    },
    async isRevoked(issuer, index) {
      if (!Number.isInteger(index) || index < 0) throw new Error('an index is a non-negative integer');
      return (await read('is_revoked', ({ Address, nativeToScVal }) => [new Address(issuer).toScVal(), nativeToScVal(index, { type: 'u32' })])) === true;
    },
  };
}
