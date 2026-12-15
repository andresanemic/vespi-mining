import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { crewPayments, type CrewNetwork } from './crew.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type VisitStore } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { handProof } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, planIssue, requestSecret } from './credential.ts';

const periodId = 'a'.repeat(64);
function setup(handed: boolean, root = 1n) {
  const values = new Map<string, string>();
  const store: VisitStore = { getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v); }, removeItem: k => { values.delete(k); } };
  const visit = emptyVisit();
  visit.wallets.jefatura = { contractId: 'issuer', credentialId: 'key' };
  visit.credentials.operator = { certificationId: 'operator', equipo: 1, programa: 0, index: 0, secret: '', salt: '', commitment: '', receiptHash: '', desde: 20261207, hasta: 20271207, confirmed: 'issued' };
  visit.month = { step: 'done', periodId, escrow: 'escrow', issuer: 'issuer', operatorId: 'operator', equipo: 1, mascara: 15, cupos: 3, counted: 0, approved: false, released: false, handed: [] };
  saveVisit(store, visit);
  if (handed) handProof(store, periodId, 'operator', { proof: { pi_a: [], pi_b: [], pi_c: [] }, publicSignals: [], nullifier: '1', root: '1' });
  let sent = 0;
  let counted = false;
  let confirm!: () => void;
  const pending = new Promise<void>(resolve => { confirm = () => { counted = true; resolve(); }; });
  const chain: CrewNetwork = {
    root: async () => root, context: async () => 0n,
    submissionCounted: async () => counted,
    submit: async () => { sent++; await pending; },
    period: async () => ({ count: counted ? 1 : 0, approved: false }),
    approve: async () => { throw new Error('the slots are incomplete'); },
  };
  return { store, send: crewPayments(store, chain).sendProofs, sent: () => sent, confirm };
}

test('sent means counted on chain', async () => {
  const { store, send, sent, confirm } = setup(true);
  const sending = send();
  await new Promise(resolve => setImmediate(resolve));
  const before = loadVisit(store).month?.countedBy ?? [];
  confirm();
  const result = await sending;
  assert.equal(sent(), 1);
  assert.deepEqual(before, []);
  assert.deepEqual(loadVisit(store).month?.countedBy, ['operator']);
  assert.equal(result.count, 1);
});

test('the contractor cannot send a proof the operator did not hand over', async () => {
  const { send, sent, confirm } = setup(false);
  confirm();
  await send();
  assert.equal(sent(), 0);
});

test('a handed proof becomes stale when the root changes', async () => {
  const { send, store, sent, confirm } = setup(true, 2n);
  const sending = send();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent(), 0);
  confirm();
  await sending;
  assert.deepEqual(loadVisit(store).month?.countedBy ?? [], []);
});

test('the demo crew use the first two transport crewmates’ authorized programs', () => {
  const { store } = setup(false);
  requestSecret(store, 'new-operator');
  const { demoCrew } = planIssue(loadVisit(store), { certificationId: 'new-operator', equipo: 1, programa: 2, ...datesOf() }, 'issuer');
  assert.deepEqual(demoCrew.map(c => [c.certificationId, c.programa]), [['demo-crew-1', 0], ['demo-crew-2', 1]]);
});
