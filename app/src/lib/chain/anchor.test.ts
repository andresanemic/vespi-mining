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
    isDeployed: async () => true,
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

// ── Corrections after the review (A2b). Cases R1-1 to R1-7 are the reviewer's, adapted to a port that
// reports the transaction hash when it is sent. ─────────────────────────────────────────────────────────
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const HASH2 = 'cd'.repeat(32);

test('the pending entry carries the transaction hash as soon as it is sent, before any confirmation', async () => {
  const store = withWallet();
  const confirm = deferred<string>();
  const sent = deferred<void>();
  const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => confirm.promise };
  const wallet: WalletPort = {
    create: async () => { throw new Error('unused'); },
    isDeployed: async () => true,
    // The real port reports the hash when the kit sends, then keeps waiting for the kit's own polling.
    signAnchor: async (_r, _w, _h, onSent) => { onSent?.('tx-early'); sent.resolve(); await sleep(30); return { txHash: 'tx-early' }; },
  };
  const p = anchorReceipt('jefatura', HASH, { store, chain, wallet });
  await sent.promise;
  assert.equal(loadVisit(store).pending[0]?.hash, 'tx-early');
  confirm.resolve('SUCCESS');
  assert.deepEqual(await p, { tx: 'tx-early' });
});

test('R1-1 a signature that confirms after the 60 s cap is not lost: its transaction stays readable', async () => {
  const store = withWallet();
  const anchored = new Set<string>();
  const chain: AnchorChain = {
    isAnchored: async (s, h) => anchored.has(`${s}:${h}`),
    waitForTransaction: async () => { anchored.add(`C-JEFATURA:${HASH}`); return 'SUCCESS'; },
  };
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async () => { await sleep(80); return { txHash: 'tx-late' }; } };
  await assert.rejects(anchorReceipt('jefatura', HASH, { store, chain, wallet, timeoutMs: 30 }), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout');
  await sleep(120);
  const r = await reconcilePending(store, chain);
  assert.deepEqual(r.confirmed, [{ role: 'jefatura', receiptHash: HASH, tx: 'tx-late' }]);
});

test('R1-2 a sent transaction that has not confirmed within 60 s is a timeout, and its entry stays with its hash', async () => {
  const store = withWallet();
  const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => 'TIMEOUT' };
  // The kit's own polling gave up: the port returns the hash it sent instead of failing.
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async () => ({ txHash: 'tx-sent' }) };
  let seen: unknown;
  await anchorReceipt('jefatura', HASH, { store, chain, wallet }).catch(e => { seen = e; });
  assert.equal((seen as AnchorError).kind, 'timeout');
  assert.equal((seen as AnchorError).sent, true);
  assert.deepEqual(loadVisit(store).pending.map((p: { hash?: string }) => p.hash), ['tx-sent']);
});

test('R1-4 two calls for the same step at once ask the passkey once', async () => {
  const store = withWallet();
  let signs = 0;
  const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => 'SUCCESS' };
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async () => { signs++; await sleep(20); return { txHash: `tx-${signs}` }; } };
  const [a, b] = await Promise.all([anchorReceipt('jefatura', HASH, { store, chain, wallet }), anchorReceipt('jefatura', HASH, { store, chain, wallet })]);
  assert.equal(signs, 1);
  assert.deepEqual(a, b);
});

test('R1-5 a transaction that FAILED because the pair was already anchored does not say the step failed', async () => {
  const store = withWallet();
  const anchored = new Set<string>();
  const chain: AnchorChain = { isAnchored: async (s, h) => anchored.has(`${s}:${h}`), waitForTransaction: async () => { anchored.add(`C-JEFATURA:${HASH}`); return 'FAILED'; } };
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async () => ({ txHash: 'tx-second' }) };
  // Another transaction anchored the pair; the one that failed carries no anchor event and is not named.
  assert.deepEqual(await anchorReceipt('jefatura', HASH, { store, chain, wallet }), { tx: null });
});

test('R1-6 reconcilePending does not drop an entry saved while it was reading the chain', async () => {
  const store = withWallet();
  saveVisit(store, { ...loadVisit(store), pending: [{ kind: 'anchor', receiptHash: HASH, startedAt: Date.now() }] });
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  const chain: AnchorChain = { isAnchored: async () => { await gate; return true; }, waitForTransaction: async () => 'SUCCESS' };
  const p = reconcilePending(store, chain);
  await sleep(5);
  const v = loadVisit(store);
  saveVisit(store, { ...v, pending: [...v.pending, { kind: 'anchor', receiptHash: HASH2, startedAt: Date.now() }] });
  release();
  await p;
  assert.deepEqual(loadVisit(store).pending.map((x: { receiptHash?: string }) => x.receiptHash), [HASH2]);
});

test('R1-7 the cap does not blame the network while nothing has been sent', async () => {
  const store = withWallet();
  const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => 'SUCCESS' };
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: () => new Promise(() => {}) };
  let seen: unknown;
  await anchorReceipt('jefatura', HASH, { store, chain, wallet, timeoutMs: 30 }).catch(e => { seen = e; });
  assert.equal((seen as AnchorError).kind, 'timeout');
  assert.equal((seen as AnchorError).sent, false);
  assert.doesNotMatch((seen as Error).message, /network did not confirm/);
});

test('a cancelled passkey wrapped by the kit is "cancelled"', async () => {
  const store = withWallet();
  const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => 'SUCCESS' };
  const notAllowed = Object.assign(new Error('The operation either timed out or was not allowed.'), { name: 'NotAllowedError' });
  // What the kit returns, wrapped once more by the port: Error -> SmartAccountError -> NotAllowedError.
  const kitError = Object.assign(new Error(notAllowed.message, { cause: notAllowed }), { name: 'SmartAccountError' });
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async () => { throw new Error('anchor was not submitted', { cause: kitError }); } };
  await assert.rejects(anchorReceipt('jefatura', HASH, { store, chain, wallet }), (e: unknown) => e instanceof AnchorError && e.kind === 'cancelled');
  assert.deepEqual(loadVisit(store).pending, []);
});

// ── Second pass of corrections (A2c) ────────────────────────────────────────────────────────────────
test('A2c-D an older signature still unconfirmed keeps its hash when the next attempt is cancelled', async () => {
  const store = withWallet();
  // Sent 70 s ago, before a reload, and not on chain yet: past its 60 s, so the step may be signed again.
  saveVisit(store, { ...loadVisit(store), pending: [{ kind: 'anchor', receiptHash: HASH, hash: 'tx-first', startedAt: Date.now() - 70_000 }] });
  const anchored = new Set<string>();
  const chain: AnchorChain = { isAnchored: async (s, h) => anchored.has(`${s}:${h}`), waitForTransaction: async () => 'SUCCESS' };
  const cancel = Object.assign(new Error('The operation either timed out or was not allowed.'), { name: 'NotAllowedError' });
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async () => { throw new Error('nothing was sent', { cause: cancel }); } };
  await assert.rejects(anchorReceipt('jefatura', HASH, { store, chain, wallet }), (e: unknown) => e instanceof AnchorError && e.kind === 'cancelled');
  assert.deepEqual(loadVisit(store).pending.map(p => p.hash), ['tx-first']);
  anchored.add(`C-JEFATURA:${HASH}`); // the first signature lands after all
  assert.deepEqual((await reconcilePending(store, chain)).confirmed, [{ role: 'jefatura', receiptHash: HASH, tx: 'tx-first' }]);
});

test('A2c-D a new attempt that sends replaces the older entry with its own hash and start', async () => {
  const store = withWallet();
  saveVisit(store, { ...loadVisit(store), pending: [{ kind: 'anchor', receiptHash: HASH, hash: 'tx-first', startedAt: Date.now() - 70_000 }] });
  let seen: unknown;
  const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => { seen = loadVisit(store).pending; return 'SUCCESS'; } };
  const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async (_r, _w, _h, onSent) => { onSent?.('tx-second'); return { txHash: 'tx-second' }; } };
  assert.deepEqual(await anchorReceipt('jefatura', HASH, { store, chain, wallet }), { tx: 'tx-second' });
  const during = seen as { hash?: string; startedAt: number }[];
  assert.equal(during.length, 1);
  assert.equal(during[0].hash, 'tx-second');
  assert.ok(Date.now() - during[0].startedAt < 5_000);
});

// ── Third pass (A2d) ────────────────────────────────────────────────────────────────────────────────
test('A2d-3 a network cut while waiting for a sent signature is an AnchorError of kind network, and the entry stays', async () => {
  for (const inFlight of [false, true]) {
    const store = withWallet();
    if (inFlight) saveVisit(store, { ...loadVisit(store), pending: [{ kind: 'anchor', receiptHash: HASH, hash: 'tx-first', startedAt: Date.now() - 5_000 }] });
    const chain: AnchorChain = { isAnchored: async () => false, waitForTransaction: async () => { throw new TypeError('Failed to fetch'); } };
    const wallet: WalletPort = { create: async () => { throw new Error('unused'); }, isDeployed: async () => true, signAnchor: async (_r, _w, _h, onSent) => { onSent?.('tx-first'); return { txHash: 'tx-first' }; } };
    await assert.rejects(anchorReceipt('jefatura', HASH, { store, chain, wallet }), (e: unknown) => e instanceof AnchorError && e.kind === 'network' && e.sent && (e.cause as Error).name === 'TypeError');
    assert.deepEqual(loadVisit(store).pending.map(p => p.hash), ['tx-first'], inFlight ? 'found in flight after a reload' : 'sent in this call');
  }
});
