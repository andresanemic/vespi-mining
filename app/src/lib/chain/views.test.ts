import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { contractorView, principalView } from './views.ts';

const crew = ['First Demo', 'Second Demo', 'Third Demo'].map((nombre, i) => ({ id: `id-${i}`, nombre, certificate: `cert-${i}` }));
const month = { step: 'done', escrow: 'escrow', cupos: 3, equipo: 1, mascara: 15, handed: [], counted: 2, approved: false, released: false } as const;

test('principalView returns no person field and no certificate number for any crew member', () => {
  const view = principalView({ crew }, { ...emptyVisit(), month: { ...month, handed: [], countedBy: ['id-0', 'id-1'] } });
  assert.deepEqual(view, { cupos: 3, cubiertos: 2, pago: 'held', monto: '100 XLM', escrowUrl: 'https://viewer.trustlesswork.com/escrow?network=testnet' });
});

test('contractorView returns name and state only, in crew order for every combination of states', () => {
  for (let bits = 0; bits < 8; bits++) {
    const countedBy = crew.filter((_, i) => bits & (1 << i)).map(p => p.id);
    const view = contractorView({ crew }, { ...emptyVisit(), month: { ...month, handed: [], countedBy, counted: countedBy.length } });
    assert.deepEqual(view, { crew: crew.map(p => ({ nombre: p.nombre, estado: countedBy.includes(p.id) ? 'sent' : 'missing' })), cubiertos: countedBy.length, cupos: 3 });
  }
});
