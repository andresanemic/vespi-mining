import assert from 'node:assert/strict';
import { after, test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { crewPayments, type CrewNetwork } from './crew.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type VisitStore } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { handProof } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, planIssue, requestSecret } from './credential.ts';

import vector from './vectors/vigencia.json' with { type: 'json' };

const [rootSignal, , , , contextSignal, nullifier] = vector.cases[0].publicSignals;
const proof = { proof: vector.cases[0].proof, publicSignals: vector.cases[0].publicSignals, nullifier, root: rootSignal };
after(async () => { await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate(); });

const periodId = 'a'.repeat(64);
function setup(handed: boolean, root = BigInt(rootSignal), equipment = 1, recipient = 'operator') {
  const values = new Map<string, string>();
  const store: VisitStore = { getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v); }, removeItem: k => { values.delete(k); } };
  const visit = emptyVisit();
  visit.wallets.jefatura = { contractId: 'issuer', credentialId: 'key' };
  visit.credentials.operator = { certificationId: 'operator', equipo: 1, programa: 0, index: 0, secret: '', salt: '', commitment: '', receiptHash: '', desde: 20261207, hasta: 20271207, confirmed: 'issued' };
  visit.month = { step: 'done', periodId, escrow: 'escrow', issuer: 'issuer', operatorId: 'operator', equipo: 1, mascara: 15, cupos: 3, counted: 0, approved: false, released: false, handed: [] };
  saveVisit(store, visit);
  if (handed) handProof(store, periodId, recipient, proof);
  let sent = 0;
  let counted = false;
  let accepted!: () => void;
  let finish!: () => void;
  const submitted = new Promise<void>(resolve => { accepted = resolve; });
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const confirm = (onChain = true) => { counted = onChain; finish(); };
  const chain: CrewNetwork = {
    root: async () => root, context: async () => BigInt(contextSignal),
    submissionCounted: async () => counted,
    submit: async () => { sent++; accepted(); await pending; },
    period: async () => ({ count: counted ? 1 : 0, approved: false, issuer: 'issuer', equipo: equipment, mascara: 15, fecha_control: 20261207, cupos: 3 }),
    approve: async () => { throw new Error('the slots are incomplete'); },
  };
  return { store, send: crewPayments(store, chain).sendProofs, sent: () => sent, confirm, submitted };
}

test('sent means counted on chain', async () => {
  const { store, send, sent, confirm, submitted } = setup(true);
  const sending = send();
  await Promise.race([submitted, sending]);
  const before = loadVisit(store).month?.countedBy ?? [];
  confirm();
  const result = await sending;
  assert.equal(sent(), 1);
  assert.deepEqual(before, []);
  assert.deepEqual(loadVisit(store).month?.countedBy, ['operator']);
  assert.equal(result.count, 1);
  assert.equal(result.operator, 'counted');
  assert.equal(loadVisit(store).presentations?.[periodId].evidence?.code, 'ok');
  assert.equal((await send()).operator, 'already-counted');
  assert.equal(sent(), 1);
});

test('the contractor cannot send a proof the operator did not hand over', async () => {
  const { send, sent, confirm } = setup(false);
  confirm();
  assert.equal((await send()).operator, 'not-handed');
  assert.equal(sent(), 0);
});

test('a handed proof becomes stale when the root changes', async () => {
  const { send, store, sent, confirm } = setup(true, 2n);
  const sending = send();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent(), 0);
  confirm();
  assert.equal((await sending).operator, 'stale');
  assert.deepEqual(loadVisit(store).month?.countedBy ?? [], []);
});

test('the demo crew use the first two transport crewmates’ authorized programs', () => {
  const { store } = setup(false);
  requestSecret(store, 'new-operator');
  const { demoCrew } = planIssue(loadVisit(store), { certificationId: 'new-operator', equipo: 1, programa: 2, ...datesOf() }, 'issuer');
  assert.deepEqual(demoCrew.map(c => [c.certificationId, c.programa]), [['demo-crew-1', 0], ['demo-crew-2', 1]]);
});

test('a proof for different on-chain equipment is refused by the kernel', async () => {
  const { send, sent, store, confirm } = setup(true, BigInt(rootSignal), 2);
  confirm(false);
  const result = await send();
  assert.equal(result.operator, 'invalid');
  assert.equal(result.verification, 'public_inputs_mismatch');
  assert.equal(sent(), 0);
  assert.equal(loadVisit(store).presentations?.[periodId].evidence?.code, 'public_inputs_mismatch');
});

test('a presentation from somebody other than the visit operator is ignored', async () => {
  const { send, sent, confirm, store } = setup(true, BigInt(rootSignal), 1, 'another-operator');
  confirm();
  assert.equal((await send()).operator, 'not-handed');
  assert.equal(sent(), 0);
  assert.deepEqual(loadVisit(store).month?.countedBy ?? [], []);
});

test('a submission that returns without appearing on chain is left uncounted', async () => {
  const { store, send, sent, confirm } = setup(true);
  confirm(false);
  await assert.rejects(send(), /still waiting to be counted/);
  assert.equal(sent(), 1);
  assert.deepEqual(loadVisit(store).month?.countedBy ?? [], []);
});
