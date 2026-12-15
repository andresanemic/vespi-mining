import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, leavesWithout, planIssue, requestSecret, withIssued } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { ProofError, generateProof, handProof, handedFor } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { verifyPresentation } from './zkverify.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, VISIT_KEY, type VisitStore } from './visit.ts';

// @ts-expect-error Node runs these TypeScript files directly.
import { FIELD } from './poseidon.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { buildTree, fieldToHex } from './tree.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { sorobanHex, toSoroban } from './formats.ts';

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
  const { store, root, result: r } = await reviewProof();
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
  assert.ok(!Object.hasOwn(h, 'root'));
  assert.deepEqual([h.certificationId, h.nullifier, h.presentedRoot, h.at], ['cert-1', fake.nullifier, fake.root, 1]);
  assert.deepEqual(h.proof, fake.proof);
  assert.ok(!JSON.stringify(loadVisit(store).presentations).includes(loadVisit(store).credentials['cert-1'].secret));
  assert.throws(() => handProof(store, 'nope', 'cert-1', fake), /period id/);
});

test('a proof saved with the legacy root field loads with the presented root', () => {
  const { store, root } = issuedVisit();
  const c = v.cases[0];
  const period = v.periodIdHex;
  const visit = loadVisit(store);
  const handed = { certificationId: 'cert-1', proof: JSON.stringify(c.proof), publicSignals: c.publicSignals, nullifier: c.nullifier, root: String(root), at: 1 };
  store.setItem(VISIT_KEY, JSON.stringify({ ...visit, presentations: { [period]: handed } }));
  const loaded = handedFor(store, period);
  assert.equal(loaded?.presentedRoot, String(root));
  assert.ok(loaded && !Object.hasOwn(loaded, 'root'));
});

let generated: Promise<{ store: VisitStore; root: bigint; result: Awaited<ReturnType<typeof generateProof>> }> | undefined;
function reviewProof() {
  return generated ??= (async () => {
    const { store, root } = issuedVisit();
    return { store, root, result: await generateProof(request(root), { store, wasm: WASM, zkey: ZKEY }) };
  })();
}

test('a generated proof verifies only with its equipment, mask, date, context and root', async () => {
  const { root, result } = await reviewProof();
  const expected = request(root);
  assert.equal((await verifyPresentation({ ...result, expected })).status, 'verified');
  for (const changed of [
    { equipo: 2 }, { mascara: 4 }, { fechaControl: 20261208 },
    { contexto: v.contexts.gate }, { root: v.tree.root },
  ]) {
    assert.equal((await verifyPresentation({ ...result, expected: { ...expected, ...changed } })).status, 'public_inputs_mismatch');
  }
});

test('changing the signals to match a different request cannot verify the original proof', async () => {
  const { root, result } = await reviewProof();
  const expected = { ...request(root), equipo: 2, mascara: 4, fechaControl: 20261208, contexto: v.contexts.gate };
  const publicSignals = [String(root), '2', '4', '20261208', v.contexts.gate, result.nullifier];
  assert.equal((await verifyPresentation({ ...result, publicSignals, expected })).status, 'invalid_proof');
});

test('a generated proof rejects aliased, padded and foreign nullifiers and excess signals', async () => {
  const { root, result } = await reviewProof();
  const expected = request(root);
  for (const nullifier of [String(BigInt(result.nullifier) + FIELD), '0' + result.nullifier]) {
    assert.equal((await verifyPresentation({ ...result, nullifier, expected })).status, 'malformed');
  }
  assert.equal((await verifyPresentation({ ...result, nullifier: v.cases[0].nullifier, expected })).status, 'public_inputs_mismatch');
  assert.equal((await verifyPresentation({ ...result, publicSignals: [...result.publicSignals, '0'], expected })).status, 'malformed');
});

test('a generated presentation exposes only the proof, public signals, nullifier, root and time', async () => {
  const { store, result } = await reviewProof();
  const c = loadVisit(store).credentials['cert-1'];
  const out = JSON.stringify(result);
  for (const secret of [c.secret, c.salt, BigInt(c.secret).toString(16), BigInt(c.salt).toString(16),
    c.receiptHash, (BigInt('0x' + c.receiptHash) & ((1n << 248n) - 1n)).toString()]) {
    assert.ok(!out.includes(secret));
  }
  assert.deepEqual(Object.keys(result).sort(), ['ms', 'nullifier', 'proof', 'publicSignals', 'root']);
});

test('generation and verification accept the same unprefixed root returned by the registry', async () => {
  const { store, root, result } = await reviewProof();
  const expected = { ...request(root), root: fieldToHex(root) };
  const generation = generateProof(expected, { store, prove: async () => result });
  const verification = verifyPresentation({ ...result, expected });
  const [proof, verdict] = await Promise.allSettled([generation, verification]);
  assert.deepEqual({
    generation: proof.status === 'fulfilled' ? proof.value.root : String(proof.reason),
    verification: verdict.status === 'fulfilled' ? verdict.value.status : String(verdict.reason),
  }, { generation: String(root), verification: 'verified' });
});

test('a revoked credential produces a named error before attempting to prove', async () => {
  const { store } = issuedVisit();
  const visit = loadVisit(store);
  const credential = visit.credentials['cert-1'];
  const leaves = leavesWithout(visit, credential.index);
  saveVisit(store, { ...visit, leaves, credentials: { 'cert-1': { ...credential, confirmed: 'revoked' } } });
  const root = buildTree(leaves.map(BigInt)).root;
  let attempted = false;
  const prove = async (inputs: Record<string, unknown>, wasm: string | Uint8Array, zkey: string | Uint8Array) => {
    attempted = true;
    const { groth16 } = await import('snarkjs');
    return groth16.fullProve(inputs, wasm, zkey) as never;
  };
  await assert.rejects(generateProof(request(root), { store, wasm: WASM, zkey: ZKEY, prove }), { name: 'ProofError', kind: 'no-credential' });
  assert.equal(attempted, false);
});

test('a missing proving key from real snarkjs produces a named network error', async () => {
  const { store, root } = issuedVisit();
  await assert.rejects(generateProof(request(root), { store, wasm: WASM, zkey: ZKEY + '.missing' }),
    { name: 'ProofError', kind: 'network' });
});

test('a generated proof uses big endian G1 and imaginary-first G2 for Soroban', async () => {
  const { result } = await reviewProof();
  const { pi_a: a, pi_b: b, pi_c: c } = result.proof;
  const hex = sorobanHex(toSoroban(result.proof));
  const be = (coordinate: string) => BigInt(coordinate).toString(16).padStart(64, '0');
  assert.equal(hex.a, be(a[0]) + be(a[1]));
  assert.equal(hex.b, be(b[0][1]) + be(b[0][0]) + be(b[1][1]) + be(b[1][0]));
  assert.equal(hex.c, be(c[0]) + be(c[1]));
});

test('a request must supply a valid issuer root before proving', async () => {
  const { store, root } = issuedVisit();
  const prove = async () => { throw new Error('must not prove'); };
  for (const invalid of [undefined, 'not a root']) {
    await assert.rejects(generateProof({ ...request(root), root: invalid as never }, { store, prove }),
      { name: 'ProofError', kind: 'bad-request' });
  }
});
