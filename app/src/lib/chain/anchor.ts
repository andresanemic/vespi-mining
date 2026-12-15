// Anchoring a step's receipt: the role's wallet signs anchor(wallet, receiptHash) on receipt_anchor, and the
// step advances only once the network confirms it. The wait is bounded to 60 seconds in total; past that, or
// on an error, the step reopens and the screen says what happened. A signature in flight is kept in the visit
// (pending) with its transaction hash as soon as it is sent, so a reload reads the chain instead of signing
// again, and the signature log can still link the transaction of a step that confirmed late.
import type { PendingTx, Role, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';
import type { WalletPort } from './wallet';

export const ANCHOR_TIMEOUT_MS = 60_000;

export type AnchorChain = {
  /** receipt_anchor.anchored(signer, hash): whether this signer anchored this hash. */
  isAnchored(signer: string, hash: string): Promise<boolean>;
  /** Resolves with the transaction's final status (SUCCESS, FAILED) or TIMEOUT. */
  waitForTransaction(txHash: string, timeoutMs: number): Promise<string>;
};

/** 'network': the confirmation of a sent signature could not be read; its entry stays for reconcilePending. */
export type AnchorErrorKind = 'timeout' | 'failed' | 'cancelled' | 'no-wallet' | 'network';
export class AnchorError extends Error {
  readonly kind: AnchorErrorKind;
  /** Whether a transaction was sent: a timeout with sent = true may still land, and reconcilePending reads it. */
  readonly sent: boolean;
  constructor(kind: AnchorErrorKind, message: string, options?: { cause?: unknown; sent?: boolean }) {
    super(message, options);
    this.kind = kind;
    this.sent = options?.sent ?? false;
    this.name = 'AnchorError';
  }
}

export type AnchorDeps = {
  store: VisitStore; chain: AnchorChain; wallet: WalletPort; timeoutMs?: number; now?: () => number;
  /**
   * What signs and sends, when it is not wallet.signAnchor: a call that anchors `receiptHash` under the role's wallet
   * as part of something else (crew_gate.issue anchors the validation receipt). Same contract as signAnchor.
   */
  send?: (onSent: (txHash: string) => void) => Promise<{ txHash: string }>;
};

const ROLES: Role[] = ['operador', 'instructor', 'jefatura'];

/** chain.waitForTransaction, with a read that fails reported as an AnchorError: the transaction was sent. */
async function waitSent(chain: AnchorChain, txHash: string, timeoutMs: number): Promise<string> {
  try {
    return await chain.waitForTransaction(txHash, timeoutMs);
  } catch (e) {
    throw new AnchorError('network', 'the signature was sent but the network could not be read to confirm it', { cause: e, sent: true });
  }
}
const isEntry = (p: PendingTx, receiptHash: string) => p.kind === 'anchor' && p.receiptHash === receiptHash;
function updatePending(store: VisitStore, receiptHash: string, change: (p: PendingTx) => PendingTx | null) {
  const v = loadVisit(store);
  const pending = v.pending.flatMap(p => (isEntry(p, receiptHash) ? [change(p)].filter((x): x is PendingTx => x !== null) : [p]));
  saveVisit(store, { ...v, pending });
}
/** Replaces the receipt's entry with `entry`, or adds it if another pass removed it meanwhile. */
function putPending(store: VisitStore, entry: PendingTx) {
  const v = loadVisit(store);
  saveVisit(store, { ...v, pending: [...v.pending.filter(p => !isEntry(p, entry.receiptHash!)), entry] });
}

/** True when the error, or any error it wraps, is the browser's «the passkey was not used». */
export function isPasskeyCancelled(e: unknown): boolean {
  for (let cur = e, depth = 0; cur && depth < 8; cur = (cur as { cause?: unknown }).cause, depth++) {
    const name = (cur as { name?: string }).name;
    if (name === 'NotAllowedError' || name === 'AbortError') return true;
  }
  return false;
}

// One anchoring per role and receipt at a time, per visit store: a double tap or a repeated effect waits for
// the same signature instead of asking the passkey twice.
const inFlight = new WeakMap<VisitStore, Map<string, Promise<{ tx: string | null }>>>();

/**
 * Has `role`'s wallet anchor `receiptHash` and resolves once the network confirms it: { tx } with the
 * transaction hash, or { tx: null } when this wallet had already anchored it. Rejects with an AnchorError:
 * 'timeout' after 60 s in total (`sent` says whether a transaction left; its pending entry, with its hash,
 * stays for reconcilePending), 'network' (sent, and its confirmation could not be read; the entry stays too),
 * 'failed', 'cancelled' (the passkey dialog was dismissed) or 'no-wallet'.
 */
export function anchorReceipt(role: Role, receiptHash: string, deps: AnchorDeps): Promise<{ tx: string | null }> {
  let byStore = inFlight.get(deps.store);
  if (!byStore) inFlight.set(deps.store, (byStore = new Map()));
  const key = `${role}:${receiptHash}`;
  const running = byStore.get(key);
  if (running) return running;
  const p = anchorOnce(role, receiptHash, deps).finally(() => byStore!.delete(key));
  byStore.set(key, p);
  return p;
}

async function anchorOnce(role: Role, receiptHash: string, deps: AnchorDeps): Promise<{ tx: string | null }> {
  const { store, chain, wallet } = deps;
  const timeoutMs = deps.timeoutMs ?? ANCHOR_TIMEOUT_MS;
  const now = deps.now ?? Date.now;
  const w = loadVisit(store).wallets[role];
  if (!w) throw new AnchorError('no-wallet', `${role} has no wallet in this visit`);
  // A signature already sent for this step, possibly before a reload: the visit keeps it with its hash.
  const prior = loadVisit(store).pending.find(p => isEntry(p, receiptHash) && p.hash);
  if (await chain.isAnchored(w.contractId, receiptHash)) {
    // Already on chain (for instance, confirmed after its timeout): name its transaction if the visit has it.
    if (prior) updatePending(store, receiptHash, () => null);
    return { tx: prior?.hash ?? null };
  }

  /** The outcome of a sent transaction; `clear` removes the entry (false once the 60 s cap answered). */
  async function settle(status: string, txHash: string, clear: boolean): Promise<{ tx: string | null }> {
    if (status === 'SUCCESS' || status === 'FAILED') {
      // A FAILED transaction whose pair is anchored: another transaction anchored it, not this one.
      const anchored = status === 'SUCCESS' || (await chain.isAnchored(w!.contractId, receiptHash));
      // After a timeout the entry stays: reconcilePending reports it, with its hash.
      if (clear) updatePending(store, receiptHash, () => null);
      if (anchored) return { tx: status === 'SUCCESS' ? txHash : null };
      throw new AnchorError('failed', 'the anchor transaction failed on the network', { sent: true });
    }
    throw new AnchorError('timeout', 'the network did not confirm the signature within 60 seconds', { sent: true });
  }

  if (prior && now() - prior.startedAt < timeoutMs) {
    // Still in flight: wait for that transaction instead of asking the passkey again.
    const status = await waitSent(chain, prior.hash!, Math.max(0, timeoutMs - (now() - prior.startedAt)));
    return settle(status, prior.hash!, true);
  }

  const started = now();
  // An older entry with a hash stays until this attempt sends: cancelling it must not erase that hash.
  if (!prior) putPending(store, { kind: 'anchor', receiptHash, startedAt: started });

  let sentHash: string | undefined;
  let gaveUp = false;
  const recordSent = (txHash: string) => {
    if (sentHash === txHash) return;
    sentHash = txHash;
    putPending(store, { kind: 'anchor', receiptHash, hash: txHash, startedAt: started, sentAt: now() });
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      gaveUp = true;
      reject(sentHash
        ? new AnchorError('timeout', 'the network did not confirm the signature within 60 seconds', { sent: true })
        : new AnchorError('timeout', 'no signature was sent within 60 seconds', { sent: false }));
    }, timeoutMs);
  });

  const flow = (async (): Promise<{ tx: string | null }> => {
    let txHash: string;
    try {
      ({ txHash } = await (deps.send ? deps.send(recordSent) : wallet.signAnchor(role, w, receiptHash, recordSent)));
    } catch (e) {
      // Nothing was sent: this attempt's entry goes (an older one with a hash stays), and the step reopens
      // with the real cause.
      if (!gaveUp && !sentHash && !prior) updatePending(store, receiptHash, () => null);
      if (sentHash) throw new AnchorError('timeout', 'the signature was sent but its confirmation could not be read', { cause: e, sent: true });
      const cancelled = isPasskeyCancelled(e);
      throw new AnchorError(cancelled ? 'cancelled' : 'failed', cancelled ? 'the passkey was not used' : 'the signature could not be made or sent', { cause: e });
    }
    recordSent(txHash);
    const status = await waitSent(chain, txHash, Math.max(0, timeoutMs - (now() - started)));
    return settle(status, txHash, !gaveUp);
  })();
  flow.catch(() => {}); // a flow that ends after the cap has nobody waiting for it

  try {
    return await Promise.race([flow, cap]);
  } finally {
    clearTimeout(timer);
  }
}

export type Reconciled = {
  confirmed: { role: Role; receiptHash: string; tx: string | null }[];
  waiting: PendingTx[];
  reopened: PendingTx[];
};

/**
 * On load: each pending anchor is looked up on the chain under the visit's wallets. Anchored: confirmed, with
 * the transaction hash it was sent with, and removed. Not anchored within 60 s of its start: still waiting.
 * Older: the step reopens and the entry is removed. Nothing is ever signed again here, and an entry another
 * step saves meanwhile is kept.
 */
export async function reconcilePending(store: VisitStore, chain: AnchorChain, now: () => number = Date.now): Promise<Reconciled> {
  const v = loadVisit(store);
  const out: Reconciled = { confirmed: [], waiting: [], reopened: [] };
  const resolved = new Set<string>();
  for (const p of v.pending) {
    if (p.kind !== 'anchor' || !p.receiptHash) continue;
    let found: Role | null = null;
    for (const role of ROLES) {
      const w = v.wallets[role];
      if (w && (await chain.isAnchored(w.contractId, p.receiptHash))) { found = role; break; }
    }
    if (found) { out.confirmed.push({ role: found, receiptHash: p.receiptHash, tx: p.hash ?? null }); resolved.add(p.receiptHash); }
    else if (now() - p.startedAt < ANCHOR_TIMEOUT_MS) out.waiting.push(p);
    else { out.reopened.push(p); resolved.add(p.receiptHash); }
  }
  // Read the visit again: only the entries this pass resolved leave it.
  const latest = loadVisit(store);
  saveVisit(store, { ...latest, pending: latest.pending.filter(p => !(p.kind === 'anchor' && p.receiptHash && resolved.has(p.receiptHash))) });
  return out;
}

/** receipt_anchor.anchored(signer, hash), read with a throwaway source account: no key, no fee. */
export async function isAnchored(cfg: { rpcUrl: string; networkPassphrase: string; receiptAnchor: string }, signer: string, receiptHash: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(receiptHash)) throw new Error('a receipt hash is 64 hex characters');
  const { Account, Address, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative } = await import('@stellar/stellar-sdk');
  const server = new rpc.Server(cfg.rpcUrl);
  const bytes = Uint8Array.from(receiptHash.match(/../g)!.map(b => parseInt(b, 16)));
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee: '100', networkPassphrase: cfg.networkPassphrase })
    .addOperation(new Contract(cfg.receiptAnchor).call('anchored', new Address(signer).toScVal(), nativeToScVal(bytes, { type: 'bytes' })))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`anchored() could not be read: ${sim.error}`);
  return scValToNative(sim.result!.retval) === true;
}

/** The real chain for anchorReceipt and reconcilePending: the testnet RPC. */
export function rpcAnchorChain(cfg: { rpcUrl: string; networkPassphrase: string; receiptAnchor: string }): AnchorChain {
  return {
    isAnchored: (signer, hash) => isAnchored(cfg, signer, hash),
    async waitForTransaction(txHash, timeoutMs) {
      const { rpc } = await import('@stellar/stellar-sdk');
      // @ts-expect-error Node runs these TypeScript files directly.
      const { waitForTransaction } = await import('./accounts.ts');
      return waitForTransaction(new rpc.Server(cfg.rpcUrl), txHash, timeoutMs);
    },
  };
}
