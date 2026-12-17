import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { approvalAction, canCover, createMonth, type MonthDeps } from './month.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type Credential, type VisitStore } from './visit.ts';

const slots = { equipo: 1, cantidad: 3, mascara: 15 } as const;
const crew = [0, 2, 3].map((programa, i) => ({ equipo: 1, programa, certificationId: `member-${i}`, confirmed: 'issued', desde: 20261207, hasta: 20271207 } as Credential));
function setup(credential: boolean) {
  const values = new Map<string, string>();
  const store: VisitStore = { getItem: k => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v); }, removeItem: k => { values.delete(k); } };
  const visit = emptyVisit();
  if (credential) {
    const complete = crew.map(c => ({ ...c, secret: '', commitment: '', salt: '', receiptHash: '', index: 0 }));
    visit.wallets.jefatura = { contractId: 'issuer', credentialId: 'issuer-key' };
    visit.credentials[complete[0].certificationId] = complete[0];
    visit.demoCrew = complete.slice(1);
  }
  saveVisit(store, visit);
  let attempts = 0;
  const trace: string[] = [];
  const deps: MonthDeps = {
    store, accounts: async () => { trace.push('accounts'); }, deploy: async () => { trace.push('deploy'); return 'same escrow'; },
    setApprover: async id => { trace.push(`approver: ${id}`); if (++attempts === 1) throw new Error('interrupted'); },
    openPeriod: async month => { trace.push(`period: ${month.escrow}`); return 'period-id'; },
    fund: async id => { trace.push(`fund: ${id}`); }, demoProofs: async () => { trace.push('proofs'); },
  };
  return { store, trace, deps };
}

test('retries from the failed step and never deploys a second escrow', async () => {
  const { store, trace, deps } = setup(true);
  await assert.rejects(createMonth(slots, () => {}, deps), /approver/);
  assert.equal(loadVisit(store).month?.step, 'approver');
  const month = await createMonth(slots, () => {}, deps);
  assert.equal(month.step, 'done');
  assert.deepEqual(trace, ['accounts', 'deploy', 'approver: same escrow', 'approver: same escrow', 'period: same escrow', 'fund: same escrow', 'proofs']);
});

test('the month cannot be created before the visit credential exists', async () => {
  const { deps, trace } = setup(false);
  await assert.rejects(createMonth(slots, () => {}, deps), /credential/);
  assert.deepEqual(trace, []);
});

test('canCover says no for another equipment and for four slots', () => {
  assert.deepEqual(canCover({ ...slots, equipo: 2 }, crew), { ok: false, reason: 'equipment' });
  assert.deepEqual(canCover({ ...slots, cantidad: 4 }, crew), { ok: false, reason: 'too-many' });
  assert.deepEqual(canCover({ ...slots, mascara: 1 }, crew), { ok: false, reason: 'programs' });
  assert.deepEqual(canCover(slots, crew), { ok: true });
});

test('with the contract route flagged unavailable, manual approval is offered only once the slots are complete', () => {
  const month = { counted: 2, cupos: 3, approved: false, released: false };
  assert.equal(approvalAction(month, false), null);
  assert.equal(approvalAction({ ...month, counted: 3 }, false), 'manual');
  assert.equal(approvalAction({ ...month, counted: 3 }), 'contract');
});

test('a demonstration credential cannot fill the slot reserved for the operator', async () => {
  const { deps, trace } = setup(true);
  await assert.rejects(createMonth({ ...slots, cantidad: 1, mascara: 4 }, () => {}, deps), /programs/);
  assert.deepEqual(trace, []);
});

test('month creation selects an operator whose credential covers the reserved slot', async () => {
  const { store, deps } = setup(true);
  const visit = loadVisit(store);
  visit.credentials.eligible = { ...visit.credentials['member-0'], certificationId: 'eligible', programa: 2 };
  saveVisit(store, visit);
  const selection = { ...slots, cantidad: 1, mascara: 4 };
  await assert.rejects(createMonth(selection, () => {}, deps), /approver/);
  assert.equal((await createMonth(selection, () => {}, deps)).operatorId, 'eligible');
});
