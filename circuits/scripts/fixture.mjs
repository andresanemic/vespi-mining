// Deterministic test credentials and inputs. These are fixed test values for the shared vectors,
// not the demo secrets the app creates in each visit.
import { createHash } from 'node:crypto';
import { buildTree, contractStrKey, digestToField, periodContext, periodIdOf, gateContext, poseidon } from './lib.mjs';

const label = (s) => digestToField(createHash('sha256').update(`vespi-mining test vector: ${s}`).digest());

// Fixed, valid contract addresses used only to compute contexts in vectors and contract tests.
export const TEST_CREW_GATE = contractStrKey(createHash('sha256').update('vespi-mining test crew_gate').digest());
// The test escrow and milestone of the payment period; crew_gate derives the period id from them.
export const TEST_ESCROW = contractStrKey(createHash('sha256').update('vespi-mining test escrow').digest());
export const TEST_HITO = 0;
export const TEST_PERIOD_ID = periodIdOf(TEST_ESCROW, TEST_HITO);
export const TEST_GATE = 'ramp-1';
export const FECHA_CONTROL = 20261207;
export const MASCARA = 15;

// Index 0 is the visit's operator; 1 and 2 are the two demo crew members. All CAEX serie E (equipo 1).
const SPECS = [
  { name: 'operator', equipo: 1, programa: 1, desde: 20261207, hasta: 20271207 },
  { name: 'crewmate-1', equipo: 1, programa: 0, desde: 20261207, hasta: 20271207 },
  { name: 'crewmate-2', equipo: 1, programa: 3, desde: 20261207, hasta: 20271207 },
];

export async function credentialOf(i, spec = SPECS[i]) {
  const secret = label(`secret ${i}`);
  const commitment = await poseidon([secret]);
  const receiptHash = label(`receipt ${i}`);
  const salt = label(`salt ${i}`);
  const leaf = await poseidon([commitment, BigInt(spec.equipo), BigInt(spec.programa), BigInt(spec.desde), BigInt(spec.hasta), receiptHash, salt]);
  return { index: i, ...spec, secret, commitment, receiptHash, salt, leaf };
}

export async function demoCredentials() {
  const out = [];
  for (let i = 0; i < SPECS.length; i++) out.push(await credentialOf(i));
  return out;
}

export function contexts() {
  return {
    period: periodContext(TEST_CREW_GATE, TEST_PERIOD_ID),
    gate: gateContext(TEST_CREW_GATE, TEST_GATE, FECHA_CONTROL),
  };
}

// Circuit inputs for credential `c` proven against `tree`.
export async function inputsFor(c, tree, contexto, overrides = {}) {
  const { siblings, bits } = tree.pathOf(c.index);
  const nullifier = await poseidon([c.secret, contexto]);
  return {
    root: tree.root,
    equipo: BigInt(c.equipo),
    mascara: BigInt(MASCARA),
    fechaControl: BigInt(FECHA_CONTROL),
    contexto,
    nullifier,
    secreto: c.secret,
    programa: BigInt(c.programa),
    vigenteDesde: BigInt(c.desde),
    vigenteHasta: BigInt(c.hasta),
    hashRecibo: c.receiptHash,
    sal: c.salt,
    siblings,
    pathBits: bits.map(BigInt),
    ...overrides,
  };
}

export async function demoTree(creds) {
  return buildTree(creds.map((c) => c.leaf));
}
