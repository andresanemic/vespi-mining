// A Groth16 proof and key as snarkjs gives them, in the two other forms they travel in:
//   - the Soroban contract (crew_gate.check and submit): G1 = x || y, 32 bytes big-endian each; G2 = x.c1 || x.c0 ||
//     y.c1 || y.c0, the imaginary part first, as circuits/scripts/formats.mjs and the C1 vector fix;
//   - the Vespi kernel's createZkVerifier: decimal coordinates, G1 [x, y], G2 [[c0, c1], [c0, c1]], and a key with
//     schema 'vespi-groth16-bn254-v1'.
// Points must be affine (z = 1) and every coordinate below the base field order.

/** The BN254 base field order (coordinates). */
export const BASE_FIELD = 0x30644e72e131a029b85045b68181585d97816a916871ca8d3c208c16d87cfd47n;

export type SnarkProof = { pi_a: string[]; pi_b: string[][]; pi_c: string[]; protocol?: string; curve?: string };
export type SnarkVk = {
  protocol: string; curve: string; nPublic: number;
  vk_alpha_1: string[]; vk_beta_2: string[][]; vk_gamma_2: string[][]; vk_delta_2: string[][]; IC: string[][];
  [k: string]: unknown;
};
type G1 = [string, string];
type G2 = [[string, string], [string, string]];
export type KernelProof = { a: G1; b: G2; c: G1 };
export type KernelVk = { schema: 'vespi-groth16-bn254-v1'; nPublic: number; alpha: G1; beta: G2; gamma: G2; delta: G2; ic: G1[] };

const coord = (s: string) => {
  const v = BigInt(s);
  if (v < 0n || v >= BASE_FIELD) throw new Error('a coordinate outside the base field');
  return v;
};
const affineG1 = (p: string[]): G1 => {
  if (p.length !== 3 || p[2] !== '1') throw new Error('a G1 point that is not affine');
  coord(p[0]); coord(p[1]);
  return [p[0], p[1]];
};
const affineG2 = (p: string[][]): G2 => {
  if (p.length !== 3 || p[2][0] !== '1' || p[2][1] !== '0') throw new Error('a G2 point that is not affine');
  for (const pair of [p[0], p[1]]) for (const x of pair) coord(x);
  return [[p[0][0], p[0][1]], [p[1][0], p[1][1]]];
};
const be32 = (s: string) => {
  const hex = coord(s).toString(16).padStart(64, '0');
  return Uint8Array.from(hex.match(/../g)!.map(b => parseInt(b, 16)));
};
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const g1Bytes = (p: string[]) => { const [x, y] = affineG1(p); return join(be32(x), be32(y)); };
const g2Bytes = (p: string[][]) => { const [[x0, x1], [y0, y1]] = affineG2(p); return join(be32(x1), be32(x0), be32(y1), be32(y0)); };
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');

/** The proof as crew_gate takes it: a (64 bytes), b (128 bytes), c (64 bytes). */
export function toSoroban(proof: SnarkProof): { a: Uint8Array; b: Uint8Array; c: Uint8Array } {
  return { a: g1Bytes(proof.pi_a), b: g2Bytes(proof.pi_b), c: g1Bytes(proof.pi_c) };
}

/** The same bytes as hex strings (the form of the circuit vector and the Stellar CLI). */
export const sorobanHex = (p: { a: Uint8Array; b: Uint8Array; c: Uint8Array }) => ({ a: hex(p.a), b: hex(p.b), c: hex(p.c) });

/** The key as the contract's constructor took it, in hex. */
export function toSorobanVk(vk: SnarkVk): { alpha: string; beta: string; gamma: string; delta: string; ic: string[] } {
  return { alpha: hex(g1Bytes(vk.vk_alpha_1)), beta: hex(g2Bytes(vk.vk_beta_2)), gamma: hex(g2Bytes(vk.vk_gamma_2)), delta: hex(g2Bytes(vk.vk_delta_2)), ic: vk.IC.map(p => hex(g1Bytes(p))) };
}

export function toKernelProof(proof: SnarkProof): KernelProof {
  return { a: affineG1(proof.pi_a), b: affineG2(proof.pi_b), c: affineG1(proof.pi_c) };
}

export function toKernelVk(vk: SnarkVk): KernelVk {
  if (vk.protocol !== 'groth16' || vk.curve !== 'bn128') throw new Error('a Groth16 key over BN254 (bn128) is expected');
  if (vk.IC.length !== vk.nPublic + 1) throw new Error('the key has one IC point per public input, plus one');
  return { schema: 'vespi-groth16-bn254-v1', nPublic: vk.nPublic, alpha: affineG1(vk.vk_alpha_1), beta: affineG2(vk.vk_beta_2), gamma: affineG2(vk.vk_gamma_2), delta: affineG2(vk.vk_delta_2), ic: vk.IC.map(affineG1) };
}

/** The proof and the key in the kernel's form. */
export function toKernel(proof: SnarkProof, vk: SnarkVk): { proof: KernelProof; verificationKey: KernelVk } {
  return { proof: toKernelProof(proof), verificationKey: toKernelVk(vk) };
}

/** Back to snarkjs, for the backend the kernel calls. */
export function fromKernelProof(p: KernelProof): SnarkProof {
  return { pi_a: [...p.a, '1'], pi_b: [[...p.b[0]], [...p.b[1]], ['1', '0']], pi_c: [...p.c, '1'], protocol: 'groth16', curve: 'bn128' };
}

export function fromKernelVk(k: KernelVk): SnarkVk {
  const g2 = (p: G2) => [[...p[0]], [...p[1]], ['1', '0']];
  return {
    protocol: 'groth16', curve: 'bn128', nPublic: k.nPublic,
    vk_alpha_1: [...k.alpha, '1'], vk_beta_2: g2(k.beta), vk_gamma_2: g2(k.gamma), vk_delta_2: g2(k.delta), IC: k.ic.map(p => [...p, '1']),
  };
}
