import { rpcAnchorChain } from '@/lib/chain/anchor';
import { generateProof, readContext, ZK_WASM, ZK_ZKEY } from '@/lib/chain/proof';
import { rpcRegistryChain } from '@/lib/chain/registry';
import { loadVisit, type Equipo } from '@/lib/chain/visit';
import { checkOnChain, verifyPresentation } from '@/lib/chain/zkverify';
import { cadena } from './firmas';
import { CONTROL_DATE } from '@/lib/chain/month';
import { paymentProofState } from '../payment/paymentProofState';

export type ProofTarget =
  | { gate: string; equipo: Equipo; mascara: number; fecha: number }
  | { periodId: string; equipo: Equipo; mascara: number; fecha: number; deadline: string };

export const RAMP = { gate: 'ramp-1', equipo: 1, mascara: 15, fecha: 20261207 } as const;
export type GeneratedProof = Awaited<ReturnType<typeof generateProof>>;
type Stage = 'preparing' | 'generating';
type PaymentProofStatus =
  | { state: 'waiting'; since: number }
  | { state: 'counted' | 'rejected' | 'registry-updated' };

export type PaymentProofRequest = Extract<ProofTarget, { periodId: string }> & {
  certificationId: string;
  status?: PaymentProofStatus;
};

type ProofTest = {
  request?: PaymentProofRequest;
  readContext?: typeof readContext;
  generate?: typeof generateProof;
};

const simulation = () => (window as Window & { __vespiProofTest?: ProofTest }).__vespiProofTest;

export function paymentProofRequest(): PaymentProofRequest | undefined {
  const test = simulation()?.request;
  if (test) return test;
  const visit = loadVisit(sessionStorage);
  const month = visit.month;
  if (month?.step !== 'done' || !month.periodId || !month.operatorId) return;
  const handed = visit.presentations?.[month.periodId.toLowerCase()];
  const saved = paymentProofState(sessionStorage, month.periodId, handed?.at);
  const status = month.countedBy?.includes(month.operatorId) ? { state: 'counted' as const }
    : saved?.state === 'waiting' && Date.now() - saved.since >= 120_000 ? undefined : saved;
  return {
    periodId: month.periodId, certificationId: month.operatorId, equipo: month.equipo,
    mascara: month.mascara, fecha: CONTROL_DATE, deadline: '2026-12-31', status,
  };
}

class ProofFlowError extends Error {
  constructor(readonly kind: string) { super(kind); }
}

export function proofProblem(error: unknown) {
  if (error && typeof error === 'object') {
    if ('exit' in error && error.exit === 'restart-tour') return 'restart';
    if ('kind' in error && typeof error.kind === 'string') return error.kind;
  }
  return 'device';
}

let artifacts: Promise<{ wasm: Uint8Array; zkey: Uint8Array }> | undefined;
function loadArtifacts() {
  const download = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new ProofFlowError('key-load');
    return new Uint8Array(await response.arrayBuffer());
  };
  artifacts ??= Promise.all([download(ZK_WASM), download(ZK_ZKEY)])
    .then(([wasm, zkey]) => ({ wasm, zkey }))
    .catch(() => { artifacts = undefined; throw new ProofFlowError('key-load'); });
  return artifacts;
}

async function registryFor(certificationId: string) {
  const visit = loadVisit(sessionStorage);
  const credential = visit.credentials[certificationId];
  const issuer = visit.wallets.jefatura?.contractId;
  if (!credential || !issuer) throw new ProofFlowError('no-credential');
  if (credential.confirmed === 'revoked') throw new ProofFlowError('revoked');
  const { config } = await cadena();
  const testDeps = (window as Window & { __vespiCadenaPrueba?: { registry?: ReturnType<typeof rpcRegistryChain> } }).__vespiCadenaPrueba;
  const registry = testDeps?.registry ?? rpcRegistryChain(config, rpcAnchorChain(config));
  const current = async () => {
    const root = await registry.currentRoot(issuer).catch(() => { throw new ProofFlowError('network'); });
    if (!root) throw new ProofFlowError('restart');
    return BigInt('0x' + root);
  };
  return { config, issuer, current, commitment: credential.commitment };
}

export async function prepareProof(certificationId: string, target: ProofTarget, stage: (stage: Stage) => void) {
  const test = simulation();
  const { config, issuer, current } = await registryFor(certificationId);
  const [root, contexto] = await Promise.all([
    current(),
    (test?.readContext ?? readContext)(config, target).catch(() => { throw new ProofFlowError('network'); }),
  ]);
  const files = test?.generate ? {} : await loadArtifacts();
  stage('generating');
  const expected = { root, equipo: target.equipo, mascara: target.mascara, fechaControl: target.fecha, contexto };
  const result = await (test?.generate ?? generateProof)({ certificationId, ...expected }, { store: sessionStorage, ...files })
    .catch(error => {
      if (proofProblem(error) !== 'network') throw error;
      artifacts = undefined;
      throw new ProofFlowError('key-load');
    });
  if ((await current()) !== root) throw new ProofFlowError('root-changed');
  const verification = await verifyPresentation({ ...result, expected });
  if (verification.status !== 'verified') throw new ProofFlowError('rejected');
  if ('gate' in target) {
    const accepted = await checkOnChain(config, { ...target, issuer, proof: result.proof, nullifier: result.nullifier })
      .catch(() => { throw new ProofFlowError('network'); });
    if (!accepted) {
      if ((await current()) !== root) throw new ProofFlowError('root-changed');
      throw new ProofFlowError('rejected');
    }
  }
  return result;
}

export async function confirmProofRoot(certificationId: string, proof: GeneratedProof) {
  const { current, commitment, issuer } = await registryFor(certificationId);
  if ((await current()).toString() !== proof.root) throw new ProofFlowError('root-changed');
  const latest = loadVisit(sessionStorage);
  const credential = latest.credentials[certificationId];
  if (credential?.confirmed === 'revoked') throw new ProofFlowError('revoked');
  if (latest.wallets.jefatura?.contractId !== issuer || credential?.commitment !== commitment) throw new ProofFlowError('no-credential');
}
