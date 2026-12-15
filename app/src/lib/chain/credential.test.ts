import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { MOCK_DATE, datesOf, parseVerifyLink, planIssue, proofInputsOf, requestSecret, verifyLink, withIssued } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { FECHA_MAQUETA } from '../lab/v2/datos.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, leafOf } from './tree.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { poseidon } from './poseidon.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildStepReceipt } from './receipts.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type VisitStore } from './visit.ts';

const ISSUER = 'C' + 'A'.repeat(55);
const memoryStore = (): VisitStore => {
  const data = new Map<string, string>();
  return { getItem: k => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: k => { data.delete(k); } };
};

test('the mock date is the lab\'s, and a validation is valid for twelve months', () => {
  assert.equal(MOCK_DATE, FECHA_MAQUETA);
  assert.deepEqual(datesOf(), { desde: 20261207, hasta: 20271207 });
  assert.deepEqual(datesOf('2028-02-29T12:00:00Z'), { desde: 20280229, hasta: 20290228 });
});

test('a request creates its secret once, keeps it in the visit and gives out only the commitment', () => {
  const store = memoryStore();
  const r = requestSecret(store, 'cert-1');
  assert.deepEqual(Object.keys(r), ['commitment']);
  const kept = loadVisit(store).requests!['cert-1'];
  assert.equal(BigInt(r.commitment), poseidon([BigInt(kept.secret)]));
  assert.deepEqual(requestSecret(store, 'cert-1'), r, 'a second signature of the same request keeps the secret');
});

test('the first issue puts the visit credential at 0 and the two demo crew members at 1 and 2; the next one appends', () => {
  const store = memoryStore();
  requestSecret(store, 'cert-1');
  requestSecret(store, 'cert-2');
  const p1 = planIssue(loadVisit(store), { certificationId: 'cert-1', equipo: 1, programa: 2, ...datesOf() }, ISSUER);
  assert.equal(p1.index, 0);
  assert.deepEqual(p1.demoCrew.map((d: { index: number; equipo: number }) => [d.index, d.equipo]), [[1, 1], [2, 1]]);
  assert.equal(p1.leaves.length, 3);
  // The jefatura's leaf comes from the commitment; the receipt is the validation receipt the issuer signs.
  const c = p1.credential;
  assert.equal(c.receiptHash, buildStepReceipt({ step: 'validate', certificationId: 'cert-1', signer: ISSUER, at: MOCK_DATE }).hash);
  assert.equal(p1.leaves[0], leafOf({ commitment: BigInt(c.commitment), equipo: 1, programa: 2, desde: 20261207, hasta: 20271207, receiptHash: c.receiptHash, salt: BigInt(c.salt) }).toString());
  assert.equal(p1.root, buildTree(p1.leaves.map(BigInt)).root);
  saveVisit(store, withIssued(loadVisit(store), p1));
  assert.deepEqual(planIssue(loadVisit(store), { certificationId: 'cert-1', equipo: 1, programa: 2, ...datesOf() }, ISSUER).root, p1.root, 'issuing again gives the same plan');
  const p2 = planIssue(loadVisit(store), { certificationId: 'cert-2', equipo: 3, programa: 0, ...datesOf() }, ISSUER);
  assert.equal(p2.index, 3);
  assert.deepEqual(p2.leaves.slice(0, 3), p1.leaves, 'earlier leaves keep their index');
  assert.notEqual(p2.root, p1.root);
});

test('only a request of this visit creates a credential', () => {
  assert.throws(() => planIssue(emptyVisit(), { certificationId: 'seeded-7', equipo: 1, programa: 0, ...datesOf() }, ISSUER), /only a request of this visit/);
});

test('the operator gets her circuit inputs: path and root of the tree that was published', () => {
  const store = memoryStore();
  requestSecret(store, 'cert-1');
  const p = planIssue(loadVisit(store), { certificationId: 'cert-1', equipo: 1, programa: 1, ...datesOf() }, ISSUER);
  saveVisit(store, withIssued(loadVisit(store), p));
  const inputs = proofInputsOf(loadVisit(store), 'cert-1')!;
  assert.equal(inputs.root, p.root);
  assert.equal(inputs.secreto, BigInt(loadVisit(store).requests!['cert-1'].secret));
  // Walking the path from the leaf gives the root, as the circuit does.
  let node = BigInt(p.leaves[0]);
  inputs.siblings.forEach((s: bigint, i: number) => { node = inputs.pathBits[i] ? poseidon([s, node]) : poseidon([node, s]); });
  assert.equal(node, p.root);
  assert.ok(proofInputsOf(loadVisit(store), 'demo-crew-2'), 'the demo crew can prove too');
  assert.equal(proofInputsOf(loadVisit(store), 'seeded-7'), null);
});

test('the verify link carries the certificate number, the issuer and the index, and reads back', () => {
  const link = verifyLink('VM-2026-0031', ISSUER, 2);
  assert.ok(link.includes(ISSUER), 'the link names the issuer');
  assert.deepEqual(parseVerifyLink(link), { certNumber: 'VM-2026-0031', issuer: ISSUER, index: 2 });
  assert.deepEqual(parseVerifyLink('?verificar=VM-1'), { certNumber: 'VM-1' }, 'a seeded certificate link has no chain part');
  assert.deepEqual(parseVerifyLink('?verificar=VM-1&emisor=nope&posicion=2'), { certNumber: 'VM-1' });
  assert.throws(() => verifyLink('VM-1', '', 2), /issuer/);
  assert.equal(parseVerifyLink('?x=1'), null);
});

// ── Corrections after the review (A3b) ──────────────────────────────────────────────────────────────
test('A3b-3 the verify link is exactly the number, the issuer and the index', () => {
  assert.equal(verifyLink('VM-004', ISSUER, 0), `?verificar=VM-004&emisor=${ISSUER}&posicion=0`);
  assert.equal(verifyLink('VM 004/á', ISSUER, 12), `?verificar=VM%20004%2F%C3%A1&emisor=${ISSUER}&posicion=12`);
});

test('A3b-3 the demo crew are real credentials of this visit: commitment = Poseidon(secret), new secrets each visit', () => {
  const crewOf = () => {
    const store = memoryStore();
    requestSecret(store, 'cert-1');
    return planIssue(loadVisit(store), { certificationId: 'cert-1', equipo: 1, programa: 1, ...datesOf() }, ISSUER).demoCrew;
  };
  const a = crewOf();
  const b = crewOf();
  for (const c of [...a, ...b]) assert.equal(c.commitment, poseidon([BigInt(c.secret)]).toString(), c.certificationId);
  assert.equal(new Set([...a, ...b].map((c: { secret: string }) => c.secret)).size, 4, 'no fixed demo secret');
  assert.equal(new Set([...a, ...b].map((c: { salt: string }) => c.salt)).size, 4, 'no fixed demo salt');
});
