// The reviewer's cases for the A3b corrections (t42, annex 3 of REVISION-A3a.md), moved into the repo by A3c.
// Rewritten where the contract changed: a pending transaction is live until txValidityMs after it was sent (the kit
// gives each call 30 s), so the shortened tests shorten that window too (deps below), and A3b-r3/r4, whose late
// issue landed after its window, now check that the next issue waits until the late one can no longer land.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { AnchorError } from './anchor.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { leafOfCredential, requestSecret } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { RegistrySyncError, chainStatus, revokeCredential, syncWithChain, validateCertification, type RegistryChain } from './registry.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt } from './receipts.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, fieldToHex } from './tree.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, VISIT_KEY, type VisitStore } from './visit.ts';
import type { CallPort, ContractCall, WalletPort } from './wallet';

const JEFATURA = 'C' + 'J'.repeat(55);
const CREW_GATE = 'C' + 'G'.repeat(55);
type Store = VisitStore & { clone(): Store };
const memoryStore = (from?: Map<string, string>): Store => {
  const data = new Map<string, string>(from);
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); }, clone: () => memoryStore(data) };
};
const visitWithJefatura = () => { const s = memoryStore(); saveVisit(s, { ...emptyVisit(), wallets: { jefatura: { contractId: JEFATURA, credentialId: 'cred-je' } } }); return s; };
const arg = (a: unknown, k: string) => (a as Record<string, string | number>)[k];
const rootOf = (leaves: string[]) => fieldToHex(buildTree(leaves.map(BigInt)).root);

/** crew_gate and receipt_anchor in memory. `lands` decides whether a call takes effect when sent; `confirm` what the app is told. */
function network(opts: { confirm?: (c: ContractCall, n: number) => string; lands?: (c: ContractCall, n: number) => boolean; invoke?: (c: ContractCall) => Promise<void> } = {}) {
  const anchored = new Set<string>(); const roots = new Map<string, string>(); const revoked = new Set<string>();
  const calls: ContractCall[] = []; const byTx = new Map<string, [ContractCall, number]>(); let n = 0;
  const stale = { root: undefined as string | null | undefined, anchored: false, revoked: false };
  let down = 0;
  const gate = () => { if (down > 0) { down--; throw new TypeError('Failed to fetch'); } };
  const apply = (w: string, call: ContractCall) => {
    if (call.method === 'issue') { anchored.add(`${w}:${arg(call.args[2], 'bytes32')}`); roots.set(w, String(arg(call.args[1], 'bytes32'))); }
    if (call.method === 'revoke') { revoked.add(`${w}:${arg(call.args[1], 'u32')}`); roots.set(w, String(arg(call.args[2], 'bytes32'))); }
  };
  const chain: RegistryChain = {
    isAnchored: async (s, h) => { gate(); return stale.anchored ? false : anchored.has(`${s}:${h}`); },
    waitForTransaction: async tx => { const [c, k] = byTx.get(tx) ?? [{ contractId: '', method: 'anchor', args: [] }, 0]; return (opts.confirm ?? (() => 'SUCCESS'))(c, k); },
    currentRoot: async issuer => { gate(); return stale.root !== undefined ? stale.root : roots.get(issuer) ?? null; },
    isRevoked: async (issuer, index) => { gate(); return stale.revoked ? false : revoked.has(`${issuer}:${index}`); },
  };
  const wallet: WalletPort & CallPort = {
    create: async () => { throw new Error('unused'); },
    isDeployed: async () => true,
    signAnchor: async (_r, w, hash, onSent) => { anchored.add(`${w.contractId}:${hash}`); const tx = `tx-${++n}`; onSent?.(tx); return { txHash: tx }; },
    invoke: async (_r, w, call, onSent) => {
      if (opts.invoke) await opts.invoke(call);
      calls.push(call); const k = calls.filter(c => c.method === call.method).length;
      if ((opts.lands ?? (() => true))(call, k)) apply(w.contractId, call);
      const tx = `tx-${++n}`; byTx.set(tx, [call, k]); onSent?.(tx);
      return { txHash: tx };
    },
  };
  return { chain, wallet, calls, roots, revoked, anchored, stale, apply, down: (reads: number) => { down = reads; } };
}
const deps = (store: VisitStore, net: ReturnType<typeof network>, timeoutMs?: number) => ({ store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE, timeoutMs, txValidityMs: timeoutMs });
const validate = (store: VisitStore, net: ReturnType<typeof network>, id: string, timeoutMs?: number) => validateCertification({ certificationId: id, equipo: 'CAEX serie E', programa: 1 }, deps(store, net, timeoutMs));
const leavesOf = (store: VisitStore) => loadVisit(store).leaves;

// ── Round 1: adversarial, on syncWithChain ───────────────────────────────────────────────────────────

test('A3b-r1 one stale read of the chain does not take a legitimate credential out of the visit', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A'); requestSecret(store, 'cert-B');
  const net = network();
  await validate(store, net, 'cert-A');
  // The next reads come from an RPC node one ledger behind: no root yet, the receipt not anchored yet.
  net.stale.root = null; net.stale.anchored = true;
  await validate(store, net, 'cert-B').catch(() => {});
  net.stale.root = undefined; net.stale.anchored = false;
  assert.ok(loadVisit(store).credentials['cert-A'], 'cert-A was issued and confirmed, and a stale answer removed it from the visit (its salt and index are gone)');
});

test('A3b-r2 one stale read of the chain does not give an annulled leaf its value back', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A'); requestSecret(store, 'cert-B');
  const net = network();
  await validate(store, net, 'cert-A');
  const rootBeforeRevoke = net.roots.get(JEFATURA)!;
  await revokeCredential('cert-A', deps(store, net));
  assert.equal(leavesOf(store)[0], '0');
  // An RPC node one ledger behind: it still has the root before the annulment and the bit not set.
  net.stale.root = rootBeforeRevoke; net.stale.revoked = true;
  await validate(store, net, 'cert-B').catch(() => {});
  net.stale.root = undefined; net.stale.revoked = false;
  const v = loadVisit(store);
  const published = net.roots.get(JEFATURA);
  const withA = rootOf(v.leaves.map((l, i) => (i === 0 ? leafOfCredential(v.credentials['cert-A']) : l)));
  assert.notEqual(published, withA, 'the annulled leaf is back in the published root');
  assert.equal(v.leaves[0], '0', 'and back in the visit');
});

test('a late issue keeps the next one waiting until its validity after submission ends', async t => {
  let now = 1_000;
  t.mock.method(Date, 'now', () => now);
  const store = visitWithJefatura();
  for (const id of ['cert-A', 'cert-B', 'cert-C']) requestSecret(store, id);
  const net = network({
    invoke: async () => { if (net.calls.length === 1) now += 90; },
    lands: (_, n) => n !== 2,
    confirm: (_, n) => n === 2 ? 'TIMEOUT' : 'SUCCESS',
  });
  await validate(store, net, 'cert-A', 100);
  await assert.rejects(validate(store, net, 'cert-B', 100), { kind: 'timeout' });
  now = 1_150;
  await assert.rejects(validate(store, net, 'cert-C', 100), { kind: 'in-flight', exit: 'retry' });
  assert.equal(net.calls.length, 2);
  now = 1_191;
  assert.equal((await validate(store, net, 'cert-C', 100)).kind, 'issued');
  assert.equal(net.roots.get(JEFATURA), rootOf(loadVisit(store).leaves));
});

test('A3b-r4 (rewritten) a registry the visit cannot rebuild stops with the way out: restart the tour', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A'); requestSecret(store, 'cert-B');
  const net = network();
  await validate(store, net, 'cert-A');
  net.roots.set(JEFATURA, 'ab'.repeat(32)); // a root this visit never published
  await assert.rejects(validate(store, net, 'cert-B'), (e: unknown) => e instanceof RegistrySyncError && e.kind === 'mismatch' && e.exit === 'restart-tour' && /restart the tour/.test((e as Error).message));
  assert.equal(net.roots.get(JEFATURA), 'ab'.repeat(32), 'nothing published over it');
});

// ── Round 3: a new set ───────────────────────────────────────────────────────────────────────────────

test('A3b-r5 the network going down in the middle of the reconciliation changes nothing in the visit', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A'); requestSecret(store, 'cert-B');
  const net = network({ confirm: c => (c.method === 'revoke' ? 'TIMEOUT' : 'SUCCESS') });
  await validate(store, net, 'cert-A'); await validate(store, net, 'cert-B');
  await revokeCredential('cert-A', deps(store, net, 20)).catch(() => {});
  // Make the visit disagree with the chain, so the next sync has work to do, and cut the network at each read in turn.
  const v0 = loadVisit(store);
  saveVisit(store, { ...v0, leaves: v0.leaves.map((l, i) => (i === 0 ? leafOfCredential(v0.credentials['cert-A']) : l)), pending: [] });
  const before = store.getItem(VISIT_KEY);
  for (let failAt = 1; failAt <= 5; failAt++) {
    let reads = 0;
    const chain: RegistryChain = {
      ...net.chain,
      currentRoot: async i => { if (++reads === failAt) throw new TypeError('Failed to fetch'); return net.chain.currentRoot(i); },
      isAnchored: async (s, h) => { if (++reads === failAt) throw new TypeError('Failed to fetch'); return net.chain.isAnchored(s, h); },
      isRevoked: async (s, i) => { if (++reads === failAt) throw new TypeError('Failed to fetch'); return net.chain.isRevoked(s, i); },
    };
    await assert.rejects(syncWithChain({ ...deps(store, net), chain }, JEFATURA), (e: unknown) => e instanceof AnchorError && e.kind === 'network', `read ${failAt}`);
    assert.equal(store.getItem(VISIT_KEY), before, `after a cut at read ${failAt}`);
  }
  await syncWithChain(deps(store, net), JEFATURA);
  assert.equal(leavesOf(store)[0], '0', 'and once the network is back, the annulled leaf goes to 0');
});

test('A3b-r6 while a validation may still land, the next one stops without signing and says so; once it cannot, the next one publishes without it', async t => {
  let now = 1_000;
  t.mock.method(Date, 'now', () => now);
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A'); requestSecret(store, 'cert-B'); requestSecret(store, 'cert-C');
  const net = network({ lands: (c, k) => !(c.method === 'issue' && k === 2), confirm: (c, k) => (c.method === 'issue' && k === 2 ? 'TIMEOUT' : 'SUCCESS') });
  await validate(store, net, 'cert-A');
  await assert.rejects(validate(store, net, 'cert-B', 200), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout');
  const sentBefore = net.calls.length;
  await assert.rejects(validate(store, net, 'cert-C', 200), (e: unknown) => e instanceof RegistrySyncError && e.kind === 'in-flight');
  assert.equal(net.calls.length, sentBefore, 'nothing signed');
  now += 220;
  const c = await validate(store, net, 'cert-C', 200);
  const v = loadVisit(store);
  assert.equal(c.kind, 'issued');
  assert.equal(v.credentials['cert-B'], undefined);
  assert.equal(net.roots.get(JEFATURA), rootOf(v.leaves));
  assert.equal(v.leaves[3], '0', 'the place of cert-B stays empty');
});

test('A3b-r7 a second tab of the same visit: it follows an annulment made in the first, and does not publish over a credential it does not know', async () => {
  const first = visitWithJefatura();
  requestSecret(first, 'cert-A'); requestSecret(first, 'cert-B');
  const net = network();
  await validate(first, net, 'cert-A');
  const second = first.clone(); // the tab is duplicated here
  await revokeCredential('cert-A', deps(first, net));
  await syncWithChain(deps(second, net), JEFATURA);
  assert.equal(leavesOf(second)[0], '0', 'the second tab takes the annulment from the chain');
  await validate(first, net, 'cert-B');
  const rootOfFirst = net.roots.get(JEFATURA);
  requestSecret(second, 'cert-Z');
  await assert.rejects(validate(second, net, 'cert-Z'), (e: unknown) => e instanceof RegistrySyncError && e.kind === 'mismatch');
  assert.equal(net.roots.get(JEFATURA), rootOfFirst, 'the root of the first tab is untouched');
});

test('A3b-r8 an annulment that never lands gives the leaf back once it cannot land any more, and the next root has it', async t => {
  let now = 1_000;
  t.mock.method(Date, 'now', () => now);
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A'); requestSecret(store, 'cert-B');
  const net = network({ lands: c => c.method !== 'revoke', confirm: c => (c.method === 'revoke' ? 'TIMEOUT' : 'SUCCESS') });
  await validate(store, net, 'cert-A');
  await assert.rejects(revokeCredential('cert-A', deps(store, net, 30)), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout');
  assert.equal(leavesOf(store)[0], '0');
  await assert.rejects(validate(store, net, 'cert-B', 30), (e: unknown) => e instanceof RegistrySyncError && e.kind === 'in-flight');
  now += 40;
  await validate(store, net, 'cert-B', 30);
  const v = loadVisit(store);
  assert.notEqual(v.leaves[0], '0');
  assert.equal(net.roots.get(JEFATURA), rootOf(v.leaves));
  assert.equal(await net.chain.isRevoked(JEFATURA, 0), false);
});

test('A3b-r9 chainStatus: an invented id reads none; a certification validated without a credential reads valid at any position', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A');
  const net = network();
  await validate(store, net, 'cert-A');
  await validate(store, net, 'certificado-sembrado'); // seeded: anchored, no credential
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'cert-A'), 'valid');
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'cert-inventado'), 'none');
  assert.equal(await chainStatus('C' + 'X'.repeat(55), 0, net.chain, 'cert-A'), 'none');
  // The declared limit, pinned so that it is seen if it changes: the position is whatever the link says.
  assert.equal(await chainStatus(JEFATURA, 999, net.chain, 'cert-A'), 'valid');
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'certificado-sembrado'), 'valid');
  // The receipt it looks for is the one issue anchored.
  const v = loadVisit(store);
  assert.equal(v.credentials['cert-A'].receiptHash, buildStepReceipt({ step: 'validate', certificationId: 'cert-A', signer: JEFATURA, at: '2026-12-07T15:00:00Z' }).hash);
});

test('when an earlier submission lands within its window the next issue keeps both leaves', async t => {
  let now = 1_000;
  t.mock.method(Date, 'now', () => now);
  const store = visitWithJefatura();
  for (const id of ['cert-A', 'cert-B', 'cert-C']) requestSecret(store, id);
  const net = network({ lands: (_, n) => n !== 2, confirm: (_, n) => n === 2 ? 'TIMEOUT' : 'SUCCESS' });
  await validate(store, net, 'cert-A', 100);
  await assert.rejects(validate(store, net, 'cert-B', 100), { kind: 'timeout' });
  now += 50;
  await assert.rejects(validate(store, net, 'cert-C', 100), { kind: 'in-flight' });
  net.apply(JEFATURA, net.calls[1]);
  assert.equal((await validate(store, net, 'cert-C', 100)).kind, 'issued');
  const visit = loadVisit(store);
  assert.ok(visit.credentials['cert-B']);
  assert.equal(net.roots.get(JEFATURA), rootOf(visit.leaves));
});

test('repeated loss of a confirmed credential leads to restarting the tour', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A');
  requestSecret(store, 'cert-B');
  await validate(store, network(), 'cert-A');
  const before = store.getItem(VISIT_KEY);
  const fresh = network();
  await assert.rejects(validate(store, fresh, 'cert-B'), { exit: 'retry' });
  await assert.rejects(validate(store, fresh, 'cert-B'), { exit: 'retry' });
  await assert.rejects(validate(store, fresh, 'cert-B'), { kind: 'mismatch', exit: 'restart-tour' });
  assert.equal(store.getItem(VISIT_KEY), before);
  assert.equal(fresh.calls.length, 0);
});

test('a failed root read leaves the stored visit and its confirmations untouched', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A');
  const net = network();
  await validate(store, net, 'cert-A');
  const before = store.getItem(VISIT_KEY);
  net.down(1);
  await assert.rejects(syncWithChain(deps(store, net), JEFATURA), { kind: 'network' });
  assert.equal(store.getItem(VISIT_KEY), before);
});

test('a stale read preserves a late credential and a matching root confirms it', async t => {
  let now = 1_000;
  t.mock.method(Date, 'now', () => now);
  const store = visitWithJefatura();
  for (const id of ['cert-A', 'cert-B', 'cert-C']) requestSecret(store, id);
  const net = network({ confirm: (_, n) => n === 2 ? 'TIMEOUT' : 'SUCCESS' });
  await validate(store, net, 'cert-A', 60);
  await assert.rejects(validate(store, net, 'cert-B', 60), { kind: 'timeout' });
  now += 80;
  const before = store.getItem(VISIT_KEY);
  assert.equal(loadVisit(store).credentials['cert-B'].confirmed, undefined);
  net.stale.root = null;
  net.stale.anchored = true;
  await assert.rejects(validate(store, net, 'cert-C', 60), { kind: 'in-flight' });
  assert.ok(store.getItem(VISIT_KEY) === before, 'the visit must retain the secret and salt of the late credential');
  net.stale.root = undefined;
  net.stale.anchored = false;
  await syncWithChain(deps(store, net, 60), JEFATURA);
  assert.equal(loadVisit(store).credentials['cert-B'].confirmed, 'issued');
  assert.equal((await validate(store, net, 'cert-C', 60)).kind, 'issued');
});
