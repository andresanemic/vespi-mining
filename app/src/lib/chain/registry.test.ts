import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { AnchorError, reconcilePending } from './anchor.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, requestSecret } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { RegistrySyncError, chainStatus, issueCredential, revokeCredential, validateCertification, type RegistryChain } from './registry.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, fieldToHex, leafOf } from './tree.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type VisitStore } from './visit.ts';
import type { CallPort, ContractCall, WalletPort } from './wallet';

const JEFATURA = 'C' + 'J'.repeat(55);
const CREW_GATE = 'C' + 'G'.repeat(55);
const memoryStore = (): VisitStore => {
  const data = new Map<string, string>();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
};
const visitWithJefatura = () => {
  const store = memoryStore();
  saveVisit(store, { ...emptyVisit(), wallets: { jefatura: { contractId: JEFATURA, credentialId: 'cred-je' } } });
  return store;
};

/** A crew_gate and receipt_anchor in memory: calls take effect when sent, as if confirmed at once. */
function fakeNetwork(opts: { failInvoke?: unknown; confirm?: string } = {}) {
  const anchored = new Set<string>();
  const roots = new Map<string, string>();
  const revoked = new Set<string>();
  const calls: ContractCall[] = [];
  const anchors: string[] = [];
  let n = 0;
  const chain: RegistryChain = {
    isAnchored: async (s, h) => anchored.has(`${s}:${h}`),
    waitForTransaction: async () => opts.confirm ?? 'SUCCESS',
    currentRoot: async issuer => roots.get(issuer) ?? null,
    isRevoked: async (issuer, index) => revoked.has(`${issuer}:${index}`),
  };
  const arg = (a: unknown, k: string) => (a as Record<string, string | number>)[k];
  const wallet: WalletPort & CallPort = {
    create: async () => { throw new Error('unused'); },
    isDeployed: async () => true,
    signAnchor: async (_r, w, hash, onSent) => { anchors.push(hash); anchored.add(`${w.contractId}:${hash}`); const tx = `tx-${++n}`; onSent?.(tx); return { txHash: tx }; },
    invoke: async (_r, w, call, onSent) => {
      if (opts.failInvoke) throw opts.failInvoke;
      calls.push(call);
      if (call.method === 'issue') { anchored.add(`${w.contractId}:${arg(call.args[2], 'bytes32')}`); roots.set(w.contractId, String(arg(call.args[1], 'bytes32'))); }
      if (call.method === 'revoke') { revoked.add(`${w.contractId}:${arg(call.args[1], 'u32')}`); roots.set(w.contractId, String(arg(call.args[2], 'bytes32'))); }
      const tx = `tx-${++n}`;
      onSent?.(tx);
      return { txHash: tx };
    },
  };
  return { chain, wallet, calls, anchors, roots, revoked };
}

test('issue publishes a root that contains the visit credential and the two demo crew leaves', async () => {
  const store = visitWithJefatura();
  const { commitment } = requestSecret(store, 'cert-1');
  const net = fakeNetwork();
  const r = await validateCertification({ certificationId: 'cert-1', equipo: 'caex serie e', programa: 2 }, { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE });
  assert.equal(r.kind, 'issued');
  // One signature: one call, crew_gate.issue(jefatura wallet, root, receipt), and no separate anchor.
  assert.equal(net.calls.length, 1);
  assert.equal(net.anchors.length, 0);
  const [call] = net.calls;
  assert.equal(call.contractId, CREW_GATE);
  assert.equal(call.method, 'issue');
  assert.deepEqual(call.args[0], { address: JEFATURA });
  const v = loadVisit(store);
  const c = v.credentials['cert-1'];
  assert.equal(c.commitment, commitment);
  const leaves = [c, ...v.demoCrew].map(x => leafOf({ commitment: BigInt(x.commitment), equipo: x.equipo, programa: x.programa, desde: x.desde, hasta: x.hasta, receiptHash: x.receiptHash, salt: BigInt(x.salt) }));
  const root = fieldToHex(buildTree(leaves).root);
  assert.deepEqual(call.args[1], { bytes32: root });
  assert.deepEqual(call.args[2], { bytes32: c.receiptHash });
  assert.equal(net.roots.get(JEFATURA), root);
  assert.deepEqual(r.kind === 'issued' && [r.root, r.index], [root, 0]);
  assert.equal(v.pending.length, 0);
});

test('validating a seeded certification anchors and does not call issue', async () => {
  const store = visitWithJefatura();
  const net = fakeNetwork();
  const r = await validateCertification({ certificationId: 'seeded-12', equipo: 'CAEX serie E', programa: 0 }, { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE });
  assert.deepEqual([r.kind, r.kind === 'anchored' && r.reason], ['anchored', 'seeded']);
  assert.equal(net.calls.length, 0);
  assert.equal(net.anchors.length, 1);
  assert.deepEqual(loadVisit(store).leaves, []);
  assert.equal(net.roots.size, 0, 'the root does not change');
});

test('a request whose equipment is off the catalog anchors and issues nothing', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-9');
  const net = fakeNetwork();
  const r = await validateCertification({ certificationId: 'cert-9', equipo: 'Cargador frontal', programa: 1 }, { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE });
  assert.deepEqual([r.kind, r.kind === 'anchored' && r.reason], ['anchored', 'off-catalog']);
  assert.equal(net.calls.length, 0);
  assert.deepEqual(loadVisit(store).credentials, {});
});

test('each validation of a request of the visit publishes a new root; the earlier leaves keep their index', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-1');
  requestSecret(store, 'cert-2');
  const net = fakeNetwork();
  const deps = { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE };
  const a = await validateCertification({ certificationId: 'cert-1', equipo: 'CAEX serie E', programa: 1 }, deps);
  const leavesAfterFirst = loadVisit(store).leaves;
  const b = await validateCertification({ certificationId: 'cert-2', equipo: 'Perforadora', programa: 3 }, deps);
  assert.ok(a.kind === 'issued' && b.kind === 'issued');
  assert.equal(b.kind === 'issued' && b.index, 3);
  assert.notEqual(a.kind === 'issued' && a.root, b.kind === 'issued' && b.root);
  assert.deepEqual(loadVisit(store).leaves.slice(0, 3), leavesAfterFirst);
  assert.equal(loadVisit(store).demoCrew.length, 2, 'the demo crew is added once');
});

test('a cancelled issue leaves the visit as it was; a timeout keeps it, and the retry sends the same root and receipt', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-1');
  const cancel = Object.assign(new Error('not allowed'), { name: 'NotAllowedError' });
  const input = { certificationId: 'cert-1', equipo: 1 as const, programa: 0 as const, ...datesOf() };
  const cancelled = fakeNetwork({ failInvoke: new Error('nothing was sent', { cause: cancel }) });
  await assert.rejects(issueCredential(input, { store, chain: cancelled.chain, wallet: cancelled.wallet, crewGate: CREW_GATE }), (e: unknown) => e instanceof AnchorError && e.kind === 'cancelled');
  assert.deepEqual([loadVisit(store).leaves, loadVisit(store).credentials, loadVisit(store).demoCrew], [[], {}, []]);

  const slow = fakeNetwork({ confirm: 'TIMEOUT' });
  await assert.rejects(issueCredential(input, { store, chain: slow.chain, wallet: slow.wallet, crewGate: CREW_GATE, timeoutMs: 50 }), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout' && e.sent);
  const kept = loadVisit(store);
  assert.equal(kept.leaves.length, 3);
  assert.equal(kept.pending.length, 1, 'the signature in flight is pending, with its hash');
  // It lands: reconcilePending sees the receipt anchored, as for any anchor.
  assert.equal((await reconcilePending(store, slow.chain)).confirmed.length, 1);
  // A retry on the same chain sends nothing more: the receipt is anchored and the root is the visit's.
  const r = await issueCredential(input, { store, chain: slow.chain, wallet: slow.wallet, crewGate: CREW_GATE });
  assert.equal(slow.calls.length, 1);
  assert.deepEqual(slow.calls[0].args[1], { bytes32: r.root }, 'the same root');
});

test('revoking replaces the leaf with zero and publishes that root in the same call; a seeded certification stays in the app', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-1');
  const net = fakeNetwork();
  const deps = { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE };
  await validateCertification({ certificationId: 'cert-1', equipo: 'CAEX serie E', programa: 1 }, deps);
  const before = loadVisit(store).leaves;
  const r = await revokeCredential('cert-1', deps);
  const expected = fieldToHex(buildTree([0n, ...before.slice(1).map(BigInt)]).root);
  assert.deepEqual(r, { tx: 'tx-2', root: expected });
  assert.deepEqual(net.calls[1], { contractId: CREW_GATE, method: 'revoke', args: [{ address: JEFATURA }, { u32: 0 }, { bytes32: expected }] });
  assert.deepEqual(loadVisit(store).leaves, ['0', ...before.slice(1)]);
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'cert-1'), 'revoked');
  assert.equal(await chainStatus(JEFATURA, 1, net.chain, 'cert-1'), 'valid');
  // Revoking again sends nothing.
  assert.deepEqual(await revokeCredential('cert-1', deps), { tx: null, root: expected });
  assert.equal(net.calls.length, 2);
  assert.deepEqual(await revokeCredential('seeded-12', deps), { kind: 'app-only' });
});

test('chainStatus: none before any issue, unreachable when the chain cannot be read', async () => {
  const net = fakeNetwork();
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'cert-1'), 'none');
  assert.equal(await chainStatus(JEFATURA, 0, { currentRoot: async () => { throw new TypeError('Failed to fetch'); }, isRevoked: async () => false, isAnchored: async () => true }, 'cert-1'), 'unreachable');
});

// ── Corrections after the review (A3b): the chain is the truth ──────────────────────────────────────
test('A3b-1 an annulment that lands after its timeout stays annulled when the next credential is issued', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A');
  requestSecret(store, 'cert-B');
  let revokeConfirm = 'TIMEOUT';
  const net = fakeNetwork({ confirm: 'SUCCESS' });
  const wait = net.chain.waitForTransaction;
  net.chain.waitForTransaction = async (tx, ms) => (net.calls.at(-1)?.method === 'revoke' ? revokeConfirm : wait(tx, ms));
  const deps = { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE };
  await validateCertification({ certificationId: 'cert-A', equipo: 'CAEX serie E', programa: 1 }, deps);
  await assert.rejects(revokeCredential('cert-A', deps), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout' && e.sent);
  assert.equal(loadVisit(store).leaves[0], '0', 'the visit has the leaf at 0 from the moment it was sent');
  revokeConfirm = 'SUCCESS';
  await validateCertification({ certificationId: 'cert-B', equipo: 'CAEX serie E', programa: 1 }, deps);
  const v = loadVisit(store);
  assert.equal(net.roots.get(JEFATURA), fieldToHex(buildTree(v.leaves.map(BigInt)).root));
  assert.equal(v.leaves[0], '0', 'the root published with cert-B keeps cert-A annulled');
  assert.deepEqual(v.pending, [], 'the annulment that landed leaves no pending entry behind');
});

test('A3b-1 a validation whose issue never reached the chain: the next one waits while it may land, then publishes without it', async () => {
  const store = visitWithJefatura();
  for (const id of ['cert-A', 'cert-B', 'cert-C']) requestSecret(store, id);
  let landB = true;
  const net = fakeNetwork();
  const invoke = net.wallet.invoke;
  net.wallet.invoke = async (role, w, call, onSent) => {
    if (call.method === 'issue' && !landB && net.calls.filter(c => c.method === 'issue').length === 1) { net.calls.push(call); onSent?.('tx-lost'); return { txHash: 'tx-lost' }; }
    return invoke(role, w, call, onSent);
  };
  const wait = net.chain.waitForTransaction;
  net.chain.waitForTransaction = async (tx, ms) => (tx === 'tx-lost' ? 'TIMEOUT' : wait(tx, ms));
  const deps = { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE };
  await validateCertification({ certificationId: 'cert-A', equipo: 'CAEX serie E', programa: 1 }, deps);
  landB = false;
  await assert.rejects(validateCertification({ certificationId: 'cert-B', equipo: 'CAEX serie E', programa: 1 }, deps), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout' && e.sent);
  const sentBefore = net.calls.length;
  // While B may still land, C is not published on a root that may be overwritten: it stops, and nothing is sent.
  await assert.rejects(validateCertification({ certificationId: 'cert-C', equipo: 'CAEX serie E', programa: 1 }, deps), (e: unknown) => e instanceof RegistrySyncError && e.kind === 'in-flight');
  assert.equal(net.calls.length, sentBefore);
  // B's 60 s are over and it is not anchored: it leaves the visit, and C's root does not hold it.
  const v = loadVisit(store);
  // B was sent 70 s ago: past the 30 s its transaction is valid for, it can no longer land.
  saveVisit(store, { ...v, pending: v.pending.map(p => ({ ...p, startedAt: p.startedAt - 70_000, ...(p.sentAt ? { sentAt: p.sentAt - 70_000 } : {}) })) });
  const c = await validateCertification({ certificationId: 'cert-C', equipo: 'CAEX serie E', programa: 1 }, deps);
  const after = loadVisit(store);
  assert.equal(after.credentials['cert-B'], undefined);
  assert.equal(after.leaves[3], '0');
  assert.equal(c.kind === 'issued' && c.root, net.roots.get(JEFATURA));
  assert.equal(net.roots.get(JEFATURA), fieldToHex(buildTree(after.leaves.map(BigInt)).root));
});

test('A3b-1 a passkey dismissed after the cap undoes the issue; a stored root the visit cannot rebuild stops the next one', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-A');
  const cancel = Object.assign(new Error('not allowed'), { name: 'NotAllowedError' });
  const net = fakeNetwork({ failInvoke: undefined });
  net.wallet.invoke = async () => { await new Promise(r => setTimeout(r, 40)); throw new Error('nothing was sent', { cause: cancel }); };
  await assert.rejects(issueCredential({ certificationId: 'cert-A', equipo: 1, programa: 0, ...datesOf() }, { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE, timeoutMs: 10 }), (e: unknown) => e instanceof AnchorError && e.kind === 'timeout' && !e.sent);
  await new Promise(r => setTimeout(r, 80));
  assert.deepEqual([Object.keys(loadVisit(store).credentials), loadVisit(store).leaves, loadVisit(store).pending], [[], [], []]);
  // Someone else's root under this issuer: nothing is published over it.
  const other = fakeNetwork();
  other.roots.set(JEFATURA, 'ff'.repeat(32));
  await assert.rejects(validateCertification({ certificationId: 'cert-A', equipo: 'CAEX serie E', programa: 1 }, { store, chain: other.chain, wallet: other.wallet, crewGate: CREW_GATE }), (e: unknown) => e instanceof RegistrySyncError && e.kind === 'mismatch');
  assert.equal(other.calls.length, 0);
});

test('A3b-2 a link with a real issuer and a certification it never validated reads none, at any index', async () => {
  const store = visitWithJefatura();
  requestSecret(store, 'cert-1');
  const net = fakeNetwork();
  await validateCertification({ certificationId: 'cert-1', equipo: 'CAEX serie E', programa: 1 }, { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE });
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'cert-1'), 'valid');
  assert.equal(await chainStatus(JEFATURA, 0, net.chain, 'invented-7'), 'none');
  assert.equal(await chainStatus(JEFATURA, 999, net.chain, 'invented-7'), 'none');
  assert.equal(await chainStatus(JEFATURA, 1, net.chain, 'certificado-001'), 'none', 'a seeded certification this issuer did not validate');
});

test('A3b-3 issue carries exactly the issuer, the root and the receipt; revoke the issuer, the index and the root; nothing is printed', async () => {
  const printed: unknown[][] = [];
  const methods = ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir', 'table'] as const;
  const original = methods.map(m => console[m]);
  methods.forEach(m => { (console as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => { printed.push(a); }; });
  try {
    const store = visitWithJefatura();
    requestSecret(store, 'cert-1');
    const net = fakeNetwork();
    const deps = { store, chain: net.chain, wallet: net.wallet, crewGate: CREW_GATE };
    const r = await validateCertification({ certificationId: 'cert-1', equipo: 'CAEX serie E', programa: 1 }, deps);
    await revokeCredential('cert-1', deps);
    const c = loadVisit(store).credentials['cert-1'];
    assert.deepEqual(net.calls[0].args, [{ address: JEFATURA }, { bytes32: r.kind === 'issued' ? r.root : '' }, { bytes32: c.receiptHash }]);
    assert.deepEqual(net.calls[1].args.map(a => Object.keys(a)[0]), ['address', 'u32', 'bytes32']);
  } finally {
    methods.forEach((m, i) => { (console as unknown as Record<string, unknown>)[m] = original[i]; });
  }
  assert.deepEqual(printed, [], 'the registry prints nothing: the visit holds secrets and salts');
});
