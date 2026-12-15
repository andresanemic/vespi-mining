import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, planIssue, requestSecret, withIssued } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { ProofError, generateProof, handProof, handedFor } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { verifyPresentation } from './zkverify.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type VisitStore } from './visit.ts';

after(async () => { await (globalThis as { curve_bn128?: { terminate(): Promise<void> } }).curve_bn128?.terminate(); });
const v = JSON.parse(readFileSync(new URL('./vectors/vigencia.json', import.meta.url), 'utf8'));
const ISSUER = 'C' + 'J'.repeat(55);
const WASM = fileURLToPath(new URL('../../../public/zk/vigencia.wasm', import.meta.url));
const ZKEY = fileURLToPath(new URL('../../../public/zk/vigencia_final.zkey', import.meta.url));
const memoryStore = (): VisitStore => {
  const data = new Map<string, string>();
  return { getItem: k => data.get(k) ?? null, setItem: (k, val) => { data.set(k, String(val)); }, removeItem: k => { data.delete(k); } };
};
/** A visit whose operator's request cert-1 (CAEX serie E, program Más) was validated and issued. */
const issuedVisit = () => {
  const store = memoryStore();
  saveVisit(store, emptyVisit());
  requestSecret(store, 'cert-1');
  const plan = planIssue(loadVisit(store), { certificationId: 'cert-1', equipo: 1, programa: 2, ...datesOf() }, ISSUER);
  saveVisit(store, withIssued(loadVisit(store), plan));
  return { store, root: plan.root };
};
const request = (root: bigint) => ({ certificationId: 'cert-1', root, equipo: 1 as const, mascara: 15, fechaControl: 20261207, contexto: BigInt(v.contexts.period) });

test('a person on leave with a valid credential generates a proof that counts', async () => {
  // The request carries the credential and the period, nothing about the person: a pause or a leave in the mock
  // cannot reach the proof. Real snarkjs, with the witness generator and key the app serves.
  const { store, root } = issuedVisit();
  const r = await generateProof(request(root), { store, wasm: WASM, zkey: ZKEY });
  assert.equal(r.publicSignals[0], root.toString());
  const verdict = await verifyPresentation({ proof: r.proof, publicSignals: r.publicSignals, nullifier: r.nullifier, expected: { root, equipo: 1, mascara: 15, fechaControl: 20261207, contexto: v.contexts.period } });
  assert.equal(verdict.status, 'verified');
  // What leaves the device carries no secret and no salt.
  const c = loadVisit(store).credentials['cert-1'];
  const out = JSON.stringify(r);
  for (const s of [c.secret, c.salt, BigInt(c.secret).toString(16), BigInt(c.salt).toString(16)]) assert.ok(!out.includes(s));
  assert.ok(r.ms > 0);
});

test('both demonstration crewmates prove with only their authorized programs accepted', async () => {
  const { store, root } = issuedVisit();
  for (const [certificationId, mascara] of [['demo-crew-1', 1], ['demo-crew-2', 2]] as const) {
    const input = { ...request(root), certificationId, mascara };
    const result = await generateProof(input, { store, wasm: WASM, zkey: ZKEY });
    const verdict = await verifyPresentation({ ...result, expected: { root, equipo: input.equipo, mascara,
      fechaControl: input.fechaControl, contexto: input.contexto } });
    assert.equal(verdict.status, 'verified');
  }
});

test('what the request cannot get is said before snarkjs runs', async () => {
  const { store, root } = issuedVisit();
  let proved = 0;
  const prove = async () => { proved++; throw new Error('must not prove'); };
  const kind = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e instanceof ProofError ? e.kind : String(e)));
  assert.equal(await kind(generateProof({ ...request(root), certificationId: 'certificado-001' }, { store, prove })), 'no-credential');
  assert.equal(await kind(generateProof({ ...request(root), root: BigInt(v.tree.rootAfterRevoking0) }, { store, prove })), 'root-changed');
  assert.equal(await kind(generateProof({ ...request(root), equipo: 2 }, { store, prove })), 'wrong-equipment');
  assert.equal(await kind(generateProof({ ...request(root), mascara: 0b1011 }, { store, prove })), 'program-not-accepted');
  assert.equal(await kind(generateProof({ ...request(root), fechaControl: 20261206 }, { store, prove })), 'not-current');
  assert.equal(await kind(generateProof({ ...request(root), fechaControl: 20271208 }, { store, prove })), 'not-current');
  assert.equal(proved, 0);
});

test('the proof handed for a period stays in the visit for the contractor, without the secret', async () => {
  const { store, root } = issuedVisit();
  const fake = { proof: v.cases[0].proof, publicSignals: v.cases[0].publicSignals, nullifier: v.cases[0].nullifier, root: root.toString() };
  const period = v.periodIdHex;
  handProof(store, period, 'cert-1', fake, 1);
  const h = handedFor(store, period.toUpperCase())!;
  assert.deepEqual([h.certificationId, h.nullifier, h.root, h.at], ['cert-1', fake.nullifier, fake.root, 1]);
  assert.deepEqual(h.proof, fake.proof);
  assert.ok(!JSON.stringify(loadVisit(store).presentations).includes(loadVisit(store).credentials['cert-1'].secret));
  assert.throws(() => handProof(store, 'nope', 'cert-1', fake), /period id/);
});
