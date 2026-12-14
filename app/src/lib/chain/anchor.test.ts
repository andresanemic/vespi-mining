import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { AnchorError, anchorReceipt, reconcilePending, type AnchorChain } from './anchor.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit, emptyVisit, type VisitStore } from './visit.ts';
import type { WalletPort } from './wallet';

const HASH = 'ab'.repeat(32);
const memoryStore = (): VisitStore => {
  const data = new Map<string, string>();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
};
const withWallet = () => {
  const store = memoryStore();
  saveVisit(store, { ...emptyVisit(), wallets: { jefatura: { contractId: 'C-JEFATURA', credentialId: 'cred-je' } } });
  return store;
};
const deferred = <T>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };

/** A simulated chain and wallet: what is anchored, which confirmations are held back, every signature. */
function fakes(opts: { confirm?: Promise<string>; anchored?: boolean; signError?: Error } = {}) {
  const anchored = new Set<string>(opts.anchored ? [`C-JEFATURA:${HASH}`] : []);
  const signed: string[] = [];
  const chain: AnchorChain = {
    isAnchored: async (signer, hash) => anchored.has(`${signer}:${hash}`),
    waitForTransaction: async () => {
      const s = await (opts.confirm ?? Promise.resolve('SUCCESS'));
      if (s === 'SUCCESS') anchored.add(`C-JEFATURA:${HASH}`);
      return s;
    },
  };
  const wallet: WalletPort = {
    create: async () => { throw new Error('not used'); },
    signAnchor: async (_role, w, hash) => {
      if (opts.signError) throw opts.signError;
      signed.push(`${w.contractId}:${hash}`);
      return { txHash: `tx-${signed.length}` };
    },
  };
  return { chain, wallet, signed, anchored };
}

test('a step does not advance until the anchor confirms', async () => {
  const store = withWallet();
  const confirm = deferred<string>();
  const { chain, wallet } = fakes({ confirm: confirm.promise });
  let settled = false;
  const p = anchorReceipt('jefatura', HASH, { store, chain, wallet }).then(r => { settled = true; return r; });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(settled, false, 'resolved before the network confirmed');
  const pending = loadVisit(store).pending;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].receiptHash, HASH);
  assert.equal(pending[0].hash, 'tx-1', 'the pending signature keeps its transaction');
  confirm.resolve('SUCCESS');
  assert.deepEqual(await p, { tx: 'tx-1' });
  assert.deepEqual(loadVisit(store).pending, [], 'the confirmed signature leaves the pending list');
});

test('timeout after 60 s reopens the step', async () => {
  const store = withWallet();
  const { chain, wallet } = fakes({ confirm: new Promise(() => {}) });
  await assert.rejects(
    anchorReceipt('jefatura', HASH, { store, chain, wallet, timeoutMs: 30 }),
    (e: unknown) => e instanceof AnchorError && e.kind === 'timeout',
  );
});

test('the default wait is 60 seconds', async () => {
  // @ts-expect-error Node runs these TypeScript files directly.
  const { ANCHOR_TIMEOUT_MS } = await import('./anchor.ts');
  assert.equal(ANCHOR_TIMEOUT_MS, 60_000);
});

test('a failed transaction and a cancelled passkey reopen the step and say which', async () => {
  const s1 = withWallet();
  const f1 = fakes({ confirm: Promise.resolve('FAILED') });
  await assert.rejects(anchorReceipt('jefatura', HASH, { store: s1, ...f1 }), (e: unknown) => e instanceof AnchorError && e.kind === 'failed');
  assert.deepEqual(loadVisit(s1).pending, []);
  const s2 = withWallet();
  const cancel = Object.assign(new Error('The operation either timed out or was not allowed.'), { name: 'NotAllowedError' });
  const f2 = fakes({ signError: cancel });
  await assert.rejects(anchorReceipt('jefatura', HASH, { store: s2, ...f2 }), (e: unknown) => e instanceof AnchorError && e.kind === 'cancelled');
  assert.deepEqual(loadVisit(s2).pending, []);
});

test('a receipt already anchored by this wallet is not signed again', async () => {
  const store = withWallet();
  const { chain, wallet, signed } = fakes({ anchored: true });
  assert.deepEqual(await anchorReceipt('jefatura', HASH, { store, chain, wallet }), { tx: null });
  assert.deepEqual(signed, []);
});

test('reconciles a pending signature from chain state on reload', async () => {
  const now = 1_000_000;
  // Confirmed while the tab was away: it is read from the chain and leaves the pending list.
  const s1 = withWallet();
  const v1 = loadVisit(s1);
  saveVisit(s1, { ...v1, pending: [{ kind: 'anchor', hash: 'tx-9', receiptHash: HASH, startedAt: now - 5_000 }] });
  const f1 = fakes({ anchored: true });
  assert.deepEqual(await reconcilePending(s1, f1.chain, () => now), { confirmed: [{ role: 'jefatura', receiptHash: HASH, tx: 'tx-9' }], waiting: [], reopened: [] });
  assert.deepEqual(loadVisit(s1).pending, []);
  // Not on chain yet and still inside the 60 s: it keeps waiting, and nothing is signed again.
  const s2 = withWallet();
  saveVisit(s2, { ...loadVisit(s2), pending: [{ kind: 'anchor', hash: 'tx-9', receiptHash: HASH, startedAt: now - 5_000 }] });
  const f2 = fakes();
  const r2 = await reconcilePending(s2, f2.chain, () => now);
  assert.deepEqual(r2.waiting.map((p: { receiptHash?: string }) => p.receiptHash), [HASH]);
  assert.equal(loadVisit(s2).pending.length, 1);
  assert.deepEqual(f2.signed, []);
  // Not on chain after 60 s: the step reopens and the pending entry is dropped.
  const r3 = await reconcilePending(s2, f2.chain, () => now + 60_000);
  assert.deepEqual(r3.reopened.map((p: { receiptHash?: string }) => p.receiptHash), [HASH]);
  assert.deepEqual(loadVisit(s2).pending, []);
});

test('a role without a wallet cannot anchor', async () => {
  const store = memoryStore();
  const { chain, wallet } = fakes();
  await assert.rejects(anchorReceipt('operador', HASH, { store, chain, wallet }), (e: unknown) => e instanceof AnchorError && e.kind === 'no-wallet');
});
