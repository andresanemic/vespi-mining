// Anchoring a step's receipt: the role's wallet signs anchor(wallet, receiptHash) on receipt_anchor, and the
// step advances only once the network confirms it. Waiting is bounded to 60 seconds; past that, or on an
// error, the step reopens and the screen says what happened. A signature in flight is kept in the visit
// (pending), so a reload reads the chain instead of signing again.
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

export type AnchorErrorKind = 'timeout' | 'failed' | 'cancelled' | 'no-wallet';
export class AnchorError extends Error {
  readonly kind: AnchorErrorKind;
  constructor(kind: AnchorErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.kind = kind;
    this.name = 'AnchorError';
  }
}

export type AnchorDeps = { store: VisitStore; chain: AnchorChain; wallet: WalletPort; timeoutMs?: number; now?: () => number };

const ROLES: Role[] = ['operador', 'instructor', 'jefatura'];
const sameEntry = (a: PendingTx, receiptHash: string) => a.kind === 'anchor' && a.receiptHash === receiptHash;
function updatePending(store: VisitStore, receiptHash: string, change: (p: PendingTx) => PendingTx | null) {
  const v = loadVisit(store);
  const pending = v.pending.flatMap(p => (sameEntry(p, receiptHash) ? [change(p)].filter((x): x is PendingTx => x !== null) : [p]));
  saveVisit(store, { ...v, pending });
}

/**
 * Has `role`'s wallet anchor `receiptHash` and resolves once the network confirms it: { tx } with the
 * transaction hash, or { tx: null } when this wallet had already anchored it. Rejects with an AnchorError:
 * 'timeout' after 60 s (the pending entry stays for reconcilePending), 'failed', 'cancelled' (the passkey
 * dialog was dismissed) or 'no-wallet' (ensureWallet first).
 */
export async function anchorReceipt(role: Role, receiptHash: string, deps: AnchorDeps): Promise<{ tx: string | null }> {
  const { store, chain, wallet } = deps;
  const timeoutMs = deps.timeoutMs ?? ANCHOR_TIMEOUT_MS;
  const now = deps.now ?? Date.now;
  const w = loadVisit(store).wallets[role];
  if (!w) throw new AnchorError('no-wallet', `${role} has no wallet in this visit`);
  if (await chain.isAnchored(w.contractId, receiptHash)) return { tx: null };

  const started = now();
  const v = loadVisit(store);
  saveVisit(store, { ...v, pending: [...v.pending.filter(p => !sameEntry(p, receiptHash)), { kind: 'anchor', receiptHash, startedAt: started }] });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AnchorError('timeout', 'the network did not confirm the signature within 60 seconds')), timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        let txHash: string;
        try {
          ({ txHash } = await wallet.signAnchor(role, w, receiptHash));
        } catch (e) {
          updatePending(store, receiptHash, () => null);
          const cancelled = (e as { name?: string })?.name === 'NotAllowedError' || (e as { name?: string })?.name === 'AbortError';
          throw new AnchorError(cancelled ? 'cancelled' : 'failed', cancelled ? 'the passkey was not used' : 'the signature was not sent', { cause: e });
        }
        updatePending(store, receiptHash, p => ({ ...p, hash: txHash }));
        const status = await chain.waitForTransaction(txHash, Math.max(0, timeoutMs - (now() - started)));
        if (status === 'SUCCESS') {
          updatePending(store, receiptHash, () => null);
          return { tx: txHash };
        }
        if (status === 'TIMEOUT') throw new AnchorError('timeout', 'the network did not confirm the signature within 60 seconds');
        updatePending(store, receiptHash, () => null);
        throw new AnchorError('failed', `the anchor transaction ended ${status}`);
      })(),
      timeout,
    ]);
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
 * On load: each pending anchor is looked up on the chain under the visit's wallets. Anchored: confirmed
 * and removed. Not anchored within 60 s of its start: still waiting. Older: the step reopens and the entry
 * is removed. Nothing is ever signed again here.
 */
export async function reconcilePending(store: VisitStore, chain: AnchorChain, now: () => number = Date.now): Promise<Reconciled> {
  const v = loadVisit(store);
  const out: Reconciled = { confirmed: [], waiting: [], reopened: [] };
  const keep: PendingTx[] = [];
  for (const p of v.pending) {
    if (p.kind !== 'anchor' || !p.receiptHash) { keep.push(p); continue; }
    let found: Role | null = null;
    for (const role of ROLES) {
      const w = v.wallets[role];
      if (w && (await chain.isAnchored(w.contractId, p.receiptHash))) { found = role; break; }
    }
    if (found) out.confirmed.push({ role: found, receiptHash: p.receiptHash, tx: p.hash ?? null });
    else if (now() - p.startedAt < ANCHOR_TIMEOUT_MS) { out.waiting.push(p); keep.push(p); }
    else out.reopened.push(p);
  }
  saveVisit(store, { ...loadVisit(store), pending: keep });
  return out;
}

/** receipt_anchor.anchored(signer, hash), read with a throwaway source account: no key, no fee. */
export async function isAnchored(cfg: { rpcUrl: string; networkPassphrase: string; receiptAnchor: string }, signer: string, receiptHash: string): Promise<boolean> {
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
