import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { VISIT_KEY, emptyVisit, loadVisit, resetVisit, saveVisit, type Visit, type VisitStore } from './visit.ts';

// The tab's sessionStorage, in memory.
const memoryStore = (): VisitStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
  };
};

// Placeholder values with the shape of the real ones; none of them is a real key.
const full = (): Visit => ({
  feeAccount: { publicKey: 'G-FEE', secret: 'fee-secret' },
  wallets: { operador: { contractId: 'C-OP', credentialId: 'cred-op' }, jefatura: { contractId: 'C-JE', credentialId: 'cred-je' } },
  accounts: {
    principal: { publicKey: 'G-PR', secret: 'pr-secret' },
    contractor: { publicKey: 'G-CO', secret: 'co-secret' },
    escrowAdmin: { publicKey: 'G-AD', secret: 'ad-secret' },
  },
  credentials: {
    'certificacion-visita': { certificationId: 'certificacion-visita', secret: '11', commitment: '22', salt: '33', equipo: 1, programa: 1, desde: 20261207, hasta: 20271207, receiptHash: 'ab'.repeat(32), index: 0 },
  },
  demoCrew: [
    { certificationId: 'demo-1', secret: '44', commitment: '55', salt: '66', equipo: 1, programa: 0, desde: 20261207, hasta: 20271207, receiptHash: 'cd'.repeat(32), index: 1 },
  ],
  leaves: ['123', '0', '456'],
  month: { step: 'period', escrow: 'C-ESCROW', periodId: '7', cupos: 3, equipo: 1, mascara: 15, handed: ['demo-1'], counted: 2, approved: false, released: false },
  pending: [{ kind: 'anchor', hash: 'tx-hash', receiptHash: 'ef'.repeat(32), startedAt: 1765119600000 }],
});

test('a reload keeps the visit', () => {
  const store = memoryStore();
  saveVisit(store, full());
  // A reload reads the same tab storage again.
  assert.deepEqual(loadVisit(store), full());
  assert.deepEqual(loadVisit(memoryStore()), emptyVisit(), 'a new tab starts an empty visit');
});

test('reset clears wallets, accounts, credentials and month', () => {
  const store = memoryStore();
  saveVisit(store, full());
  resetVisit(store);
  const visit = loadVisit(store);
  assert.deepEqual(visit, emptyVisit());
  assert.deepEqual(visit.wallets, {});
  assert.equal(visit.accounts, undefined);
  assert.equal(visit.feeAccount, undefined);
  assert.deepEqual(visit.credentials, {});
  assert.equal(visit.month, undefined);
  assert.equal(store.data.has(VISIT_KEY), false, 'no key material stays in the tab');
});

test('a stored visit with an unknown shape is discarded, not crashed on', () => {
  const broken: unknown[] = [
    '{not json',
    'null',
    '[]',
    JSON.stringify({ ...full(), wallets: 5 }),
    JSON.stringify({ ...full(), wallets: { contratista: { contractId: 'C', credentialId: 'x' } } }),
    JSON.stringify({ ...full(), feeAccount: { publicKey: 'G-FEE' } }),
    JSON.stringify({ ...full(), accounts: { principal: { publicKey: 'G', secret: 's' } } }),
    JSON.stringify({ ...full(), credentials: { x: { ...full().credentials['certificacion-visita'], equipo: 9 } } }),
    JSON.stringify({ ...full(), demoCrew: [{ certificationId: 'demo-1' }] }),
    JSON.stringify({ ...full(), leaves: [1, 2] }),
    JSON.stringify({ ...full(), month: { ...full().month, step: 'paid' } }),
    JSON.stringify({ ...full(), pending: [{ kind: 'mint', startedAt: 1 }] }),
    JSON.stringify({ wallets: {} }),
  ];
  for (const raw of broken) {
    const store = memoryStore();
    store.setItem(VISIT_KEY, raw as string);
    assert.deepEqual(loadVisit(store), emptyVisit(), `discarded: ${String(raw).slice(0, 60)}`);
    assert.equal(store.data.has(VISIT_KEY), false, 'the unreadable visit is removed');
  }
  // A store that throws (storage disabled) is an empty visit too.
  const throwing: VisitStore = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } };
  assert.deepEqual(loadVisit(throwing), emptyVisit());
});
