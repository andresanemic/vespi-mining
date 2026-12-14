// Writes the vectors shared by circuits/, contracts/ and app/ (app/src/lib/chain/vectors/vigencia.json).
// Every value of the circuit (field elements, equipment, program, mask, dates) is a decimal string;
// keys ending in Hex are 64-char big-endian hex; only indices and the tree depth are JSON numbers.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as snarkjs from 'snarkjs';
import {
  LEVELS, PRIVATE_INPUTS, PUBLIC_ORDER, buildTree, fieldToHex32, paths, readSym, sha256Hex, stringify, terminateCurves, witnessOf,
} from './lib.mjs';
import {
  FECHA_CONTROL, MASCARA, TEST_CREW_GATE, TEST_ESCROW, TEST_GATE, TEST_HITO, TEST_PERIOD_ID, contexts, demoCredentials, demoTree, inputsFor,
} from './fixture.mjs';
import { assertCanonical, toSorobanProof, toSorobanVk } from './formats.mjs';

const vk = JSON.parse(readFileSync(paths.keys.vk, 'utf8'));
const sym = readSym(paths.strict.sym);
const creds = await demoCredentials();
const tree = await demoTree(creds);
const revoked = await buildTree(creds.map((c, i) => (i === 0 ? 0n : c.leaf)));
const ctx = contexts();

async function makeCase(name, description, cred, t, context) {
  const inputs = stringify(await inputsFor(cred, t, ctx[context]));
  const w = await witnessOf(paths.strict.wasm, inputs);
  const t0 = performance.now();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(inputs, paths.served.wasm, paths.served.zkey);
  const ms = Math.round(performance.now() - t0);
  assertCanonical(publicSignals);
  if (!(await snarkjs.groth16.verify(vk, publicSignals, proof))) throw new Error(`${name} does not verify`);
  console.log(`${name}: proof in ${ms} ms`);
  return {
    name,
    description,
    credentialIndex: cred.index,
    context,
    inputs,
    leaf: String(w[sym.get('main.leaf')]),
    root: inputs.root,
    nullifier: inputs.nullifier,
    nullifierHex: fieldToHex32(BigInt(inputs.nullifier)),
    publicSignals,
    proof,
    soroban: toSorobanProof(proof),
  };
}

const cases = [
  await makeCase('operator', "The visit's operator (leaf 0) proves for the payment period.", creds[0], tree, 'period'),
  await makeCase('crewmate', 'A demo crew member (leaf 1) of the same tree proves for the same period.', creds[1], tree, 'period'),
  await makeCase('crewmateAfterRevocation', 'After leaf 0 is revoked (set to 0), leaf 1 proves against the new root.', creds[1], revoked, 'period'),
  await makeCase('operatorAtGate', 'Leaf 0 proves at gate ramp-1 on the control date (gate context).', creds[0], tree, 'gate'),
];

const vectors = {
  description: 'Shared test vectors for the Vigencia(10) circuit. Fixed test values, not demo secrets.',
  circuit: 'Vigencia(10)',
  vkSha256: sha256Hex(readFileSync(paths.keys.vk)),
  publicOrder: PUBLIC_ORDER,
  privateInputs: PRIVATE_INPUTS,
  conventions: {
    field: 'BN254 scalar field. Every circuit value (field elements, equipo, programa, mascara, dates) is a decimal string below r; keys ending in Hex are 64 hex chars, big-endian: the same field value, or the 32 bytes of the period id (periodIdHex); only index, credentialIndex and depth are JSON numbers.',
    digestToField: 'A 32-byte digest is read big-endian with its most significant byte set to zero.',
    commitment: 'Poseidon(secreto)',
    leaf: 'Poseidon(commitment, equipo, programa, vigenteDesde, vigenteHasta, hashRecibo, sal)',
    nullifier: 'Poseidon(secreto, contexto)',
    tree: `Poseidon(2) Merkle tree of depth ${LEVELS}; empty and revoked leaves are 0 and keep their index; node = Poseidon(left, right).`,
    pathBits: 'pathBits[i] is bit i of the leaf index (least significant first): 1 means the node at level i is a right child.',
    mask: 'Bit i of mascara, least significant first, accepts programa i (0 Inicia, 1 Puedo, 2 Mas, 3 Avanza).',
    dates: 'YYYYMMDD integers.',
    periodId: 'crew_gate derives it from the escrow and the milestone: the 32-byte sha256(escrow as 56 ASCII chars || hito as u32 big-endian), given here as periodIdHex.',
    periodContext: 'sha256(crewGate as 56 ASCII chars || "period" || the 32 bytes of the period id), top byte zeroed.',
    gateContext: 'sha256(crewGate as 56 ASCII chars || "gate" || gate id ASCII || date as u32 big-endian), top byte zeroed.',
    hashRecibo: 'Opaque here (sha256 of a test label, top byte zeroed); in the app it is the validation receipt digest, top byte zeroed.',
    soroban: 'G1 = x || y (32-byte big-endian each); G2 = x.c1 || x.c0 || y.c1 || y.c0 (imaginary part first); hex strings.',
  },
  crewGate: TEST_CREW_GATE,
  escrow: TEST_ESCROW,
  hito: String(TEST_HITO),
  periodIdHex: TEST_PERIOD_ID.toString('hex'),
  gate: TEST_GATE,
  fechaControl: String(FECHA_CONTROL),
  mascara: String(MASCARA),
  contexts: { period: ctx.period.toString(), gate: ctx.gate.toString() },
  contextsHex: { period: fieldToHex32(ctx.period), gate: fieldToHex32(ctx.gate) },
  credentials: creds.map((c) => ({
    index: c.index,
    name: c.name,
    equipo: String(c.equipo),
    programa: String(c.programa),
    vigenteDesde: String(c.desde),
    vigenteHasta: String(c.hasta),
    secreto: c.secret.toString(),
    commitment: c.commitment.toString(),
    hashRecibo: c.receiptHash.toString(),
    sal: c.salt.toString(),
  })),
  tree: {
    depth: LEVELS,
    leaves: creds.map((c) => c.leaf.toString()),
    root: tree.root.toString(),
    rootHex: fieldToHex32(tree.root),
    rootAfterRevoking0: revoked.root.toString(),
    rootAfterRevoking0Hex: fieldToHex32(revoked.root),
  },
  cases,
  soroban: { vk: toSorobanVk(vk) },
};

mkdirSync(path.dirname(paths.vectors), { recursive: true });
writeFileSync(paths.vectors, JSON.stringify(vectors, null, 2) + '\n');
console.log(`wrote ${paths.vectors}`);
await terminateCurves();
