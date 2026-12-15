// Verifying a presentation: every proof goes through the Vespi kernel's createZkVerifier, with the key pinned
// by its digest. The expected public inputs come from the period or the gate (root, equipo, mascara, fecha de control,
// contexto), never from whoever presents; the nullifier is the only value the presentation brings, and a verifier is
// created per presentation with it. The pairing itself is snarkjs' groth16.verify, injected as the kernel's backend.
// The same proof also goes to crew_gate.check on the chain (checkOnChain), which keeps its own key.
import kernelZk from '../kernel/zk.js';
// @ts-expect-error Node runs these TypeScript files directly.
import { fromKernelProof, fromKernelVk, sorobanHex, toKernel, toSoroban } from './formats.ts';
import type { KernelProof, KernelVk, SnarkProof, SnarkVk } from './formats';
// @ts-expect-error Node runs these TypeScript files directly.
import { FIELD } from './poseidon.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { parseRoot } from './tree.ts';
import vkJson from './vectors/verification_key.json' with { type: 'json' };

// The kernel is JavaScript with no types.
const { createZkVerifier } = kernelZk as unknown as {
  createZkVerifier(config: Record<string, unknown>): (request: { proof: KernelProof; publicInputs: string[] }) => Promise<{ verified: boolean; zk: Record<string, unknown> & { code: string } }>;
};

/** The circuit's verification key (circuits/keys/verification_key.json, the one crew_gate was deployed with). */
export const VK = vkJson as unknown as SnarkVk;
/** The kernel's digest of that key: a key with another digest never becomes a verifier. */
export const KERNEL_VK_DIGEST = 'ed3c623cca56a9bfbe254f5a3154bb9eaa159d96df877f62b2fa3b72fdfca1ac';
/** SHA-256 of the witness generator the app serves (public/zk/vigencia.wasm), named in the evidence. */
export const CIRCUIT_DIGEST = '10542be8c6ba653ef6d09456a59c5b99108819697504326d7621ba1b44971e01';
/** SHA-256 of the label 'snarkjs 0.8.0 groth16.verify bn128': it names the backend; it does not certify its code. */
export const BACKEND_DIGEST = '2e3a7268f85d0e17aead51c7c93d9e404207333a17b661b0fb876f28aa0942cc';

/** The root comes from the issuer's registry, as a field value or 32-byte hex. */
export type Expected = { root: bigint | string; equipo: number; mascara: number; fechaControl: number; contexto: bigint | string };
export type Presentation = { proof: SnarkProof; publicSignals: string[]; nullifier: string };
export type VerifyStatus = 'verified' | 'public_inputs_mismatch' | 'invalid_proof' | 'malformed' | 'config' | 'error';

type Groth16Verify = (vk: SnarkVk, publicSignals: string[], proof: SnarkProof) => Promise<boolean>;
const snarkjsVerify: Groth16Verify = async (vk, signals, proof) => {
  const { groth16 } = await import('snarkjs');
  return groth16.verify(vk as never, signals, proof as never);
};

const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], b => parseInt(b, 16));
const decimal = (v: bigint | string | number) => {
  const s = typeof v === 'bigint' ? v.toString() : String(v);
  if (!/^(0|[1-9][0-9]*)$/.test(s) || BigInt(s) >= FIELD) throw new Error('not a field element');
  return s;
};

/**
 * Verifies a presentation against what the period or gate expects. `status`: 'verified'; 'public_inputs_mismatch'
 * (the proof is for other public inputs: another root, equipment, mask, date or context); 'invalid_proof'; 'malformed'
 * (a nullifier outside the field, a point off the curve's field); 'config' (the key is not the pinned one); 'error'
 * (the backend failed). `evidence` is the kernel's zk evidence, for the presentation's receipt.
 */
export async function verifyPresentation(
  input: Presentation & { expected: Expected },
  opts: { vk?: SnarkVk; verify?: Groth16Verify } = {},
): Promise<{ status: VerifyStatus; evidence?: Record<string, unknown> }> {
  let nullifier: string;
  let expectedPublicInputs: string[];
  let kernelForm: { proof: KernelProof; verificationKey: KernelVk };
  try {
    nullifier = decimal(input.nullifier);
    const e = input.expected;
    expectedPublicInputs = [parseRoot(e.root).toString(), decimal(e.equipo), decimal(e.mascara), decimal(e.fechaControl), decimal(e.contexto), nullifier];
    kernelForm = toKernel(input.proof, opts.vk ?? VK);
  } catch {
    return { status: 'malformed' };
  }
  const verify = opts.verify ?? snarkjsVerify;
  let verifier: ReturnType<typeof createZkVerifier>;
  try {
    verifier = createZkVerifier({
      verificationKey: kernelForm.verificationKey,
      expectedVkDigest: KERNEL_VK_DIGEST,
      circuitDigest: CIRCUIT_DIGEST,
      backendDigest: BACKEND_DIGEST,
      expectedPublicInputs,
      backend: async (s: { verificationKey: KernelVk; proof: KernelProof; publicInputs: string[] }) => verify(fromKernelVk(s.verificationKey), [...s.publicInputs], fromKernelProof(s.proof)),
    });
  } catch {
    return { status: 'config' };
  }
  const answer = await verifier({ proof: kernelForm.proof, publicInputs: Array.isArray(input.publicSignals) ? [...input.publicSignals] : [] });
  const code = answer.zk.code;
  const status: VerifyStatus = code === 'ok' ? 'verified'
    : code === 'public_inputs_mismatch' ? 'public_inputs_mismatch'
    : code === 'invalid_proof' ? 'invalid_proof'
    : code === 'malformed_input' ? 'malformed'
    : 'error';
  return { status, evidence: answer.zk };
}

/**
 * crew_gate.check(issuer, gate, equipo, mascara, fecha, proof, nullifier), read by simulation with a throwaway source
 * account (no key, no fee): true only for a valid proof on the issuer's current root for that gate and date.
 */
export async function checkOnChain(
  cfg: { rpcUrl: string; networkPassphrase: string; crewGate: string },
  input: { issuer: string; gate: string; equipo: number; mascara: number; fecha: number; proof: SnarkProof; nullifier: string },
): Promise<boolean> {
  const { Account, Address, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } = await import('@stellar/stellar-sdk');
  const p = toSoroban(input.proof);
  const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(b as never);
  const proof = xdr.ScVal.scvMap([
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('a'), val: bytes(p.a) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('b'), val: bytes(p.b) }),
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('c'), val: bytes(p.c) }),
  ]);
  const nullifierHex = BigInt(decimal(input.nullifier)).toString(16).padStart(64, '0');
  const nullifier = xdr.ScVal.scvBytes(hexBytes(nullifierHex) as never);
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee: '100', networkPassphrase: cfg.networkPassphrase })
    .addOperation(new Contract(cfg.crewGate).call('check',
      new Address(input.issuer).toScVal(), nativeToScVal(input.gate, { type: 'string' }),
      nativeToScVal(input.equipo, { type: 'u32' }), nativeToScVal(input.mascara, { type: 'u32' }), nativeToScVal(input.fecha, { type: 'u32' }),
      proof, nullifier))
    .setTimeout(30)
    .build();
  const sim = await new rpc.Server(cfg.rpcUrl).simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`check() could not be read: ${sim.error}`);
  return scValToNative(sim.result!.retval) === true;
}

export { sorobanHex };
