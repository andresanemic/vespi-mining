// «Prove without showing», on the operator's device: the proof that her credential is in the issuer's tree, for the
// equipment and programs asked, current on the control date, with a nullifier bound to the period or the gate. The
// secret and the witness never leave the device: snarkjs computes both here, from the visit, with the witness
// generator and proving key the app serves (public/zk). Only the proof, its public signals and the nullifier go on.
// @ts-expect-error Node runs these TypeScript files directly.
import { proofInputsOf } from './credential.ts';
import type { SnarkProof } from './formats';
// @ts-expect-error Node runs these TypeScript files directly.
import { FIELD, poseidon } from './poseidon.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { parseRoot } from './tree.ts';
import type { Handed, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';

/** Where the app serves the circuit's artifacts (about 2.9 MiB and 3.1 MiB). */
export const ZK_WASM = '/zk/vigencia.wasm';
export const ZK_ZKEY = '/zk/vigencia_final.zkey';

export type ProofErrorKind = 'no-credential' | 'root-changed' | 'wrong-equipment' | 'program-not-accepted' | 'not-current' | 'bad-request' | 'network' | 'prover-failed';
/** Why a proof request or its preparation failed. */
export class ProofError extends Error {
  readonly kind: ProofErrorKind;
  constructor(kind: ProofErrorKind, message: string, options?: ErrorOptions) {
    super(message, options);
    this.kind = kind;
    this.name = 'ProofError';
  }
}

export type ProofRequest = {
  /** The visit's credential (or a demo crew member's) that proves. */
  certificationId: string;
  /** The issuer's current root, read from the chain; when it is not the visit's tree, the registry was updated. */
  root: bigint | string;
  equipo: 1 | 2 | 3 | 4;
  mascara: number;
  fechaControl: number;
  /** The period's or gate's context, read from crew_gate (period_context, gate_context). */
  contexto: bigint | string;
};

type Prove = (inputs: Record<string, unknown>, wasm: string | Uint8Array, zkey: string | Uint8Array) => Promise<{ proof: SnarkProof; publicSignals: string[] }>;
const snarkjsProve: Prove = async (inputs, wasm, zkey) => {
  const { groth16 } = await import('snarkjs');
  return groth16.fullProve(inputs, wasm, zkey) as Promise<{ proof: SnarkProof; publicSignals: string[] }>;
};

function proverError(cause: unknown): ProofError {
  const error = cause as (Error & { code?: string }) | undefined;
  // The browser loader can pass an HTTP error body to the key parser. Node reports missing files directly.
  if (error?.code === 'ENOENT' || error instanceof WebAssembly.CompileError ||
    /failed to fetch|fetch failed|networkerror|load failed|invalid file format|the file is not complete|version not supported/i.test(error?.message ?? '')) {
    return new ProofError('network', 'the proving files could not be loaded', { cause });
  }
  return new ProofError('prover-failed', 'the proof could not be generated', { cause });
}

/**
 * Generates the proof of `certificationId` for a period or a gate. It asks nothing about the person beyond the
 * credential: a pause, a leave or any other state of the app does not change it. Rejects with a ProofError when the
 * credential cannot prove what is asked, and with 'root-changed' when the root given is not the visit's tree.
 * `ms` is the time snarkjs took.
 */
export async function generateProof(
  input: ProofRequest,
  deps: { store: VisitStore; wasm?: string | Uint8Array; zkey?: string | Uint8Array; prove?: Prove; now?: () => number },
): Promise<{ proof: SnarkProof; publicSignals: string[]; nullifier: string; root: string; ms: number }> {
  const p = proofInputsOf(loadVisit(deps.store), input.certificationId);
  if (!p) throw new ProofError('no-credential', 'this certification has no active credential in this visit');
  let root: bigint;
  let contexto: bigint;
  try {
    root = parseRoot(input.root);
    contexto = BigInt(input.contexto);
    if (contexto < 0n || contexto >= FIELD) throw new Error('not a field element');
  } catch (cause) {
    throw new ProofError('bad-request', 'the request needs a valid root and context', { cause });
  }
  if (root !== p.root) throw new ProofError('root-changed', 'the registry was updated: generate the proof again');
  if (![1, 2, 3, 4].includes(input.equipo) || !Number.isInteger(input.mascara) || input.mascara < 1 || input.mascara > 15 || !/^\d{8}$/.test(String(input.fechaControl))) {
    throw new ProofError('bad-request', 'the request names an equipment, a mask of 1 to 15 and a YYYYMMDD date');
  }
  if (p.equipo !== input.equipo) throw new ProofError('wrong-equipment', 'this credential is for another equipment');
  if (((input.mascara >> p.programa) & 1) !== 1) throw new ProofError('program-not-accepted', 'the request does not accept this credential\'s program');
  if (input.fechaControl < p.vigenteDesde || input.fechaControl > p.vigenteHasta) throw new ProofError('not-current', 'the credential is not current on the control date');
  const nullifier = poseidon([p.secreto, contexto]);
  const inputs = {
    root: p.root.toString(), equipo: String(input.equipo), mascara: String(input.mascara), fechaControl: String(input.fechaControl),
    contexto: contexto.toString(), nullifier: nullifier.toString(),
    secreto: p.secreto.toString(), programa: String(p.programa), vigenteDesde: String(p.vigenteDesde), vigenteHasta: String(p.vigenteHasta),
    hashRecibo: p.hashRecibo.toString(), sal: p.sal.toString(), siblings: p.siblings.map(String), pathBits: p.pathBits.map(String),
  };
  const now = deps.now ?? (() => (globalThis.performance ? globalThis.performance.now() : Date.now()));
  const t0 = now();
  let result: Awaited<ReturnType<Prove>>;
  try {
    result = await (deps.prove ?? snarkjsProve)(inputs, deps.wasm ?? ZK_WASM, deps.zkey ?? ZK_ZKEY);
  } catch (cause) {
    throw proverError(cause);
  }
  const { proof, publicSignals } = result;
  const ms = Math.round(now() - t0);
  if (publicSignals[5] !== nullifier.toString() || publicSignals[0] !== p.root.toString()) {
    throw new ProofError('prover-failed', 'the prover returned signals for other inputs');
  }
  return { proof, publicSignals, nullifier: nullifier.toString(), root: p.root.toString(), ms };
}

/** The operator hands her proof for `periodId` to her contractor: it stays in the visit, where the contractor's account reads it. */
export function handProof(store: VisitStore, periodId: string, certificationId: string, generated: { proof: SnarkProof; publicSignals: string[]; nullifier: string; root: string }, at: number = Date.now()): Handed {
  if (!/^[0-9a-f]{64}$/i.test(periodId)) throw new Error('a period id is 32 bytes in hex');
  const v = loadVisit(store);
  const handed: Handed = { certificationId, proof: JSON.stringify(generated.proof), publicSignals: [...generated.publicSignals], nullifier: generated.nullifier, presentedRoot: generated.root, at };
  saveVisit(store, { ...v, presentations: { ...(v.presentations ?? {}), [periodId.toLowerCase()]: handed } });
  return handed;
}

/** What the operator handed for `periodId`, if anything. Read the expected root from the issuer's registry. */
export function handedFor(store: VisitStore, periodId: string): (Omit<Handed, 'proof'> & { proof: SnarkProof }) | null {
  const h = loadVisit(store).presentations?.[periodId.toLowerCase()];
  return h ? { ...h, proof: JSON.parse(h.proof) as SnarkProof } : null;
}

/** crew_gate.period_context(period) or gate_context(gate, fecha), read by simulation: the context a proof is bound to. */
export async function readContext(
  cfg: { rpcUrl: string; networkPassphrase: string; crewGate: string },
  of: { periodId: string } | { gate: string; fecha: number },
): Promise<bigint> {
  const { Account, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } = await import('@stellar/stellar-sdk');
  const op = 'periodId' in of
    ? new Contract(cfg.crewGate).call('period_context', xdr.ScVal.scvBytes(Uint8Array.from(of.periodId.match(/../g) ?? [], b => parseInt(b, 16)) as never))
    : new Contract(cfg.crewGate).call('gate_context', nativeToScVal(of.gate, { type: 'string' }), nativeToScVal(of.fecha, { type: 'u32' }));
  const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), { fee: '100', networkPassphrase: cfg.networkPassphrase }).addOperation(op).setTimeout(30).build();
  const sim = await new rpc.Server(cfg.rpcUrl).simulateTransaction(tx).catch((cause: unknown) => {
    throw new ProofError('network', 'the context could not be read from the network', { cause });
  });
  if (rpc.Api.isSimulationError(sim)) throw new Error(`the context could not be read: ${sim.error}`);
  const bytes = scValToNative(sim.result!.retval) as Uint8Array;
  return BigInt('0x' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''));
}
