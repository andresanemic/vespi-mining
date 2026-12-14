// Shared helpers for building, testing and producing vectors for the validity circuit.
// Everything here runs in Node; nothing is shipped to the browser.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as snarkjs from 'snarkjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BUILD = path.join(ROOT, 'build');
export const LEVELS = 10;

// BN254 scalar field order (r) and base field order (p).
export const R = 0x30644e72e131a029b85045b68181585d2833e84879b9709143e1f593f0000001n;
export const P = 0x30644e72e131a029b85045b68181585d97816a916871ca8d3c208c16d87cfd47n;

export const PUBLIC_ORDER = ['root', 'equipo', 'mascara', 'fechaControl', 'contexto', 'nullifier'];
export const PRIVATE_INPUTS = ['secreto', 'programa', 'vigenteDesde', 'vigenteHasta', 'hashRecibo', 'sal', 'siblings', 'pathBits'];

const INPUT_NAMES = new Set([...PUBLIC_ORDER, ...PRIVATE_INPUTS]);

export const paths = {
  source: path.join(ROOT, 'vigencia.circom'),
  strict: {
    r1cs: path.join(BUILD, 'vigencia.r1cs'),
    sym: path.join(BUILD, 'vigencia.sym'),
    wasm: path.join(BUILD, 'vigencia_js', 'vigencia.wasm'),
  },
  // The "lax" build is the same circuit with every line tagged `// @check` removed.
  // Tamper tests compute a fully consistent witness with it and check that witness
  // against the strict constraints, so a missing constraint shows up as a passing witness.
  lax: {
    source: path.join(BUILD, 'lax', 'vigencia_lax.circom'),
    sym: path.join(BUILD, 'lax', 'vigencia_lax.sym'),
    wasm: path.join(BUILD, 'lax', 'vigencia_lax_js', 'vigencia_lax.wasm'),
  },
  // The same circuit without only the boolean constraint on the Merkle path bits, so a dishonest
  // prover can compute a witness with a non-boolean bit; the @check lines stay.
  laxPath: {
    source: path.join(BUILD, 'laxpath', 'vigencia_laxpath.circom'),
    r1cs: path.join(BUILD, 'laxpath', 'vigencia_laxpath.r1cs'),
    sym: path.join(BUILD, 'laxpath', 'vigencia_laxpath.sym'),
    wasm: path.join(BUILD, 'laxpath', 'vigencia_laxpath_js', 'vigencia_laxpath.wasm'),
  },
  hashes: {
    source: path.join(ROOT, 'scripts', 'hashes.circom'),
    wasm: path.join(BUILD, 'hashes', 'hashes_js', 'hashes.wasm'),
  },
  keys: {
    vk: path.join(ROOT, 'keys', 'verification_key.json'),
    vkSha: path.join(ROOT, 'keys', 'vk.sha256'),
  },
  served: {
    dir: path.join(ROOT, '..', 'app', 'public', 'zk'),
    wasm: path.join(ROOT, '..', 'app', 'public', 'zk', 'vigencia.wasm'),
    zkey: path.join(ROOT, '..', 'app', 'public', 'zk', 'vigencia_final.zkey'),
  },
  vectors: path.join(ROOT, '..', 'app', 'src', 'lib', 'chain', 'vectors', 'vigencia.json'),
};

export function circomBin() {
  if (process.env.CIRCOM) return process.env.CIRCOM;
  const local = path.join(homedir(), '.local', 'bin', process.platform === 'win32' ? 'circom.exe' : 'circom');
  return existsSync(local) ? local : 'circom';
}

// Compiles a circuit; returns stdout followed by stderr, where circom writes its warnings.
export function compile(source, outDir, flags = ['--r1cs', '--wasm', '--sym']) {
  mkdirSync(outDir, { recursive: true });
  const r = spawnSync(circomBin(), [source, ...flags, '-l', path.join(ROOT, 'node_modules'), '-o', outDir], {
    encoding: 'utf8',
  });
  if (r.error) throw r.error;
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.status !== 0) throw new Error(`circom failed (${r.status}) on ${source}\n${out}`);
  return out;
}

// Blanks every `@check` line with spaces of the same length, so line numbers and character
// offsets (which circom uses to name anonymous components) stay identical to the strict build.
export function laxSource(strictText) {
  return strictText
    .split('\n')
    .map((line) => (line.includes('// @check') ? line.replace(/[^\r]/g, ' ') : line))
    .join('\n');
}

// Blanks only the boolean constraint on pathBits, keeping positions, for the path-forgery test.
export function laxPathSource(strictText) {
  return strictText
    .split('\n')
    .map((line) => (line.includes('pathBits[i] * (1 - pathBits[i]) === 0') ? line.replace(/[^\r]/g, ' ') : line))
    .join('\n');
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// A 32-byte digest as a field element: big-endian, with its most significant byte set to zero.
export function digestToField(bytes) {
  const b = Buffer.from(bytes);
  if (b.length !== 32) throw new Error('expected 32 bytes');
  b[0] = 0;
  return BigInt('0x' + b.toString('hex'));
}

export function fieldToHex32(v) {
  return v.toString(16).padStart(64, '0');
}

// Id of the payment period that crew_gate opens on an escrow milestone: the 32-byte
// sha256(escrow address as 56 ASCII chars || milestone as u32 big-endian), as a Buffer.
export function periodIdOf(escrow, hito) {
  if (escrow.length !== 56) throw new Error('escrow address must be 56 characters');
  const h = Buffer.alloc(4);
  h.writeUInt32BE(hito);
  return createHash('sha256').update(Buffer.concat([Buffer.from(escrow, 'ascii'), h])).digest();
}

// Context of a payment period: sha256(crewGate ASCII || "period" || the 32 bytes of the id), top byte zeroed.
export function periodContext(crewGate, periodId) {
  if (crewGate.length !== 56) throw new Error('crew_gate address must be 56 characters');
  if (!Buffer.isBuffer(periodId)) throw new Error('period id must be a Buffer of 32 bytes');
  const id = periodId;
  if (id.length !== 32) throw new Error('period id must be 32 bytes');
  const bytes = createHash('sha256').update(Buffer.concat([Buffer.from(crewGate, 'ascii'), Buffer.from('period', 'ascii'), id])).digest();
  return digestToField(bytes);
}

// Context of a gate: sha256(crewGate ASCII || "gate" || gate id ASCII || date as u32 big-endian), top byte zeroed.
export function gateContext(crewGate, gateId, fecha) {
  if (crewGate.length !== 56) throw new Error('crew_gate address must be 56 characters');
  const d = Buffer.alloc(4);
  d.writeUInt32BE(fecha);
  const bytes = createHash('sha256')
    .update(Buffer.concat([Buffer.from(crewGate, 'ascii'), Buffer.from('gate', 'ascii'), Buffer.from(gateId, 'ascii'), d]))
    .digest();
  return digestToField(bytes);
}

// --- Stellar StrKey for contract addresses (version byte 'C' = 2 << 3), enough to build a fixed test address.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function crc16xmodem(buf) {
  let crc = 0;
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
function base32(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function unbase32(s) {
  let bits = 0, value = 0; const out = [];
  for (const ch of s) {
    const v = B32.indexOf(ch);
    if (v < 0) throw new Error('bad base32');
    value = (value << 5) | v; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
export function contractStrKey(raw32) {
  const payload = Buffer.concat([Buffer.from([2 << 3]), Buffer.from(raw32)]);
  const crc = crc16xmodem(payload);
  return base32(Buffer.concat([payload, Buffer.from([crc & 0xff, crc >> 8])]));
}
export function decodeContractStrKey(s) {
  const all = unbase32(s);
  const payload = all.subarray(0, 33);
  const crc = crc16xmodem(payload);
  if (all[0] !== 2 << 3 || all[33] !== (crc & 0xff) || all[34] !== crc >> 8) throw new Error('invalid contract strkey');
  return payload.subarray(1);
}

// --- Symbols and witnesses

// name -> wire index (or -1 when the compiler removed the signal).
export function readSym(file) {
  const map = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const parts = line.split(',');
    if (parts.length !== 4) continue;
    map.set(parts[3].trim(), Number(parts[1]));
  }
  return map;
}

// Witness in memory, through the calculator circom generates next to each wasm.
const calculators = new Map();
export async function witnessOf(wasm, input) {
  if (!calculators.has(wasm)) {
    const require = createRequire(import.meta.url);
    const builder = require(path.join(path.dirname(wasm), 'witness_calculator.js'));
    calculators.set(wasm, await builder(readFileSync(wasm), { logOutput: false }));
  }
  const w = await calculators.get(wasm).calculateWitness(stringify(input), true);
  return w.map((v) => BigInt(v));
}

// Writes a .wtns (format version 2) for the BN254 scalar field.
export function writeWtns(file, values) {
  const n8 = 32;
  const le = (v) => { const b = Buffer.alloc(n8); let x = ((v % R) + R) % R; for (let i = 0; i < n8; i++) { b[i] = Number(x & 0xffn); x >>= 8n; } return b; };
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
  // The prime is written as itself (not reduced modulo itself).
  const primeLe = Buffer.alloc(n8);
  { let x = R; for (let i = 0; i < n8; i++) { primeLe[i] = Number(x & 0xffn); x >>= 8n; } }
  const head = Buffer.concat([u32(n8), primeLe, u32(values.length)]);
  const body = Buffer.concat(values.map(le));
  const out = Buffer.concat([
    Buffer.from('wtns', 'ascii'), u32(2), u32(2),
    u32(1), u64(head.length), head,
    u32(2), u64(body.length), body,
  ]);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, out);
}

const silent = { info() {}, warn() {}, error() {}, debug() {} };

export async function checkWitness(r1cs, values) {
  const file = path.join(BUILD, 'tmp', `c-${process.pid}-${Math.random().toString(36).slice(2)}.wtns`);
  writeWtns(file, values);
  return snarkjs.wtns.check(r1cs, file, silent);
}

// Builds a strict witness from a lax witness by signal name. When the strict build merged several
// signals into one wire and their lax values disagree, a main input wins: that is the value the
// prover claims, and the strict constraints must then fail on the internal side.
export function strictFromLax(laxValues, laxSym, strictSym) {
  const byWire = new Map();
  for (const [name, wire] of strictSym) {
    if (wire < 0) continue;
    const lw = laxSym.get(name);
    if (lw === undefined || lw < 0) throw new Error(`signal ${name} has no value in the lax build`);
    const v = laxValues[lw];
    const isInput = INPUT_NAMES.has(name.replace(/^main\./, '').replace(/\[\d+\]$/, '')) && /^main\.[A-Za-z]+(\[\d+\])?$/.test(name);
    const prev = byWire.get(wire);
    if (!prev) byWire.set(wire, { v, isInput, name });
    else if (prev.v !== v) {
      if (isInput && !prev.isInput) byWire.set(wire, { v, isInput, name });
      else if (isInput === prev.isInput) throw new Error(`ambiguous wire ${wire}: ${prev.name} vs ${name}`);
    }
  }
  const n = Math.max(...byWire.keys()) + 1;
  const values = new Array(n).fill(0n);
  values[0] = 1n;
  for (const [wire, { v }] of byWire) values[wire] = v;
  return values;
}

export function stringify(input) {
  return JSON.parse(JSON.stringify(input, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

// --- Poseidon through a tiny helper circuit, so the hashes are exactly circomlib's.
export async function poseidon(values) {
  const a = [0n, 0n, 0n, 0n, 0n, 0n, 0n];
  values.forEach((v, i) => { a[i] = v; });
  const w = await witnessOf(paths.hashes.wasm, { a });
  // Outputs come first in the witness: h1, h2, h7.
  if (values.length === 1) return w[1];
  if (values.length === 2) return w[2];
  if (values.length === 7) return w[3];
  throw new Error('poseidon helper supports arity 1, 2 and 7');
}

// Sparse Merkle tree of depth LEVELS; empty and revoked leaves are 0.
export async function buildTree(leaves) {
  const zeros = [0n];
  for (let i = 0; i < LEVELS; i++) zeros.push(await poseidon([zeros[i], zeros[i]]));
  const layers = [leaves.slice()];
  for (let lvl = 0; lvl < LEVELS; lvl++) {
    const cur = layers[lvl];
    const next = [];
    for (let i = 0; i < Math.ceil(cur.length / 2); i++) {
      const l = cur[2 * i] ?? zeros[lvl];
      const r = cur[2 * i + 1] ?? zeros[lvl];
      next.push(await poseidon([l, r]));
    }
    if (next.length === 0) next.push(zeros[lvl + 1]);
    layers.push(next);
  }
  return {
    root: layers[LEVELS][0],
    pathOf(index) {
      const siblings = [];
      const bits = [];
      let idx = index;
      for (let lvl = 0; lvl < LEVELS; lvl++) {
        const sib = idx ^ 1;
        siblings.push(layers[lvl][sib] ?? zeros[lvl]);
        bits.push(idx & 1);
        idx >>= 1;
      }
      return { siblings, bits };
    },
  };
}

// snarkjs keeps BN254 worker threads alive; end them so Node can exit.
export async function terminateCurves() {
  if (globalThis.curve_bn128) await globalThis.curve_bn128.terminate();
}
