import type { SnarkProof } from './formats';
import type { Month, VisitStore } from './visit';
// @ts-expect-error Node runs these TypeScript files directly.
import { loadVisit, saveVisit } from './visit.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { generateProof, handedFor } from './proof.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { verifyPresentation } from './zkverify.ts';
import type { Presentation, VerifyStatus } from './zkverify';

export type CrewPeriod = { count: number; approved: boolean; issuer: string; equipo: number; mascara: number; fecha_control: number; cupos: number };
type OperatorOutcome = { operator: 'not-handed' | 'stale' | 'already-counted' | 'counted' }
  | { operator: 'invalid'; verification: VerifyStatus };

export type CrewNetwork = {
  root: (issuer: string) => Promise<bigint | null>;
  context: (periodId: string) => Promise<bigint>;
  submissionCounted: (periodId: string, nullifier: string) => Promise<boolean>;
  submit: (periodId: string, proof: SnarkProof, nullifier: string) => Promise<unknown>;
  period: (periodId: string) => Promise<CrewPeriod>;
  approve: (periodId: string, role: 'principal' | 'contractor') => Promise<unknown>;
};

const inFlight = new WeakMap<VisitStore, Promise<unknown>>();

export function crewPayments(store: VisitStore, chain: CrewNetwork, artifacts?: { wasm: string; zkey: string }) {
  function current() {
    const month = loadVisit(store).month;
    if (!month?.periodId || !month.issuer) throw new Error('Open the month before sending proofs');
    return { ...month, periodId: month.periodId, issuer: month.issuer };
  }

  function update(periodId: string, change: (month: Month) => Month) {
    const visit = loadVisit(store);
    if (!visit.month || visit.month.periodId !== periodId) throw new Error('The visit changed during payment');
    saveVisit(store, { ...visit, month: change(visit.month) });
  }

  function run<T>(action: () => Promise<T>): Promise<T> {
    const prior = inFlight.get(store) ?? Promise.resolve();
    const next = prior.catch(() => {}).then(action);
    inFlight.set(store, next);
    return next.finally(() => { if (inFlight.get(store) === next) inFlight.delete(store); });
  }

  async function refresh(periodId: string) {
    const status = await chain.period(periodId);
    update(periodId, m => ({ ...m, counted: Math.max(m.counted, status.count), approved: m.approved || status.approved }));
    return status;
  }

  async function submitProof(periodId: string, certificationId: string, proof: SnarkProof, nullifier: string) {
    if (!await chain.submissionCounted(periodId, nullifier)) await chain.submit(periodId, proof, nullifier);
    if (!await chain.submissionCounted(periodId, nullifier)) throw new Error('The proof is still waiting to be counted');
    recordCounted(periodId, certificationId, nullifier);
  }

  function recordCounted(periodId: string, certificationId: string, nullifier: string) {
    update(periodId, m => ({ ...m, countedBy: [...new Set([...(m.countedBy ?? []), certificationId])],
      paymentTx: m.paymentTx?.operation === `submit:${nullifier}` ? undefined : m.paymentTx,
    }));
  }

  async function approve(periodId: string, role: 'principal' | 'contractor') {
    const status = await refresh(periodId);
    if (status.approved) {
      update(periodId, m => ({ ...m, paymentTx: m.paymentTx?.operation === 'approve' ? undefined : m.paymentTx }));
      return { count: status.count, approved: true };
    }
    if (status.count < status.cupos) return { count: status.count, approved: false };
    await chain.approve(periodId, role);
    const approved = await refresh(periodId);
    if (!approved.approved) throw new Error('The approval is still waiting for confirmation');
    update(periodId, m => ({ ...m, paymentTx: m.paymentTx?.operation === 'approve' ? undefined : m.paymentTx }));
    return { count: approved.count, approved: true };
  }

  async function verify(proof: Presentation, period: CrewPeriod, periodId: string, root: bigint) {
    return verifyPresentation({ ...proof, expected: { root, equipo: period.equipo, mascara: period.mascara,
      fechaControl: period.fecha_control, contexto: await chain.context(periodId) } });
  }

  async function sendOperator(month: ReturnType<typeof current>): Promise<OperatorOutcome> {
    const { periodId, operatorId } = month;
    const presentationKey = periodId.toLowerCase();
    const stored = loadVisit(store).presentations?.[presentationKey];
    if (operatorId && month.countedBy?.includes(operatorId)) return { operator: 'already-counted' };
    if (!stored || stored.certificationId !== operatorId) return { operator: 'not-handed' };
    if (await chain.submissionCounted(periodId, stored.nullifier)) {
      recordCounted(periodId, operatorId, stored.nullifier);
      return { operator: 'already-counted' };
    }
    const period = await chain.period(periodId);
    const root = await chain.root(period.issuer);
    if (root === null || root.toString() !== stored.presentedRoot) return { operator: 'stale' };
    let handed: ReturnType<typeof handedFor>;
    try { handed = handedFor(store, periodId); }
    catch { return { operator: 'invalid', verification: 'malformed' }; }
    if (!handed || handed.at !== stored.at || handed.proof === undefined) return { operator: 'not-handed' };
    const result = await verify(handed, period, periodId, root);
    const visit = loadVisit(store);
    const latest = visit.presentations?.[presentationKey];
    if (visit.month?.periodId !== periodId || latest?.at !== stored.at || latest?.proof !== stored.proof
      || latest?.certificationId !== operatorId || latest?.nullifier !== stored.nullifier) {
      throw new Error('The presentation changed during verification');
    }
    if (result.evidence) saveVisit(store, { ...visit, presentations: { ...visit.presentations,
      [presentationKey]: { ...latest, evidence: result.evidence },
    } });
    if (result.status !== 'verified') return { operator: 'invalid', verification: result.status };
    await submitProof(periodId, operatorId, handed.proof, handed.nullifier);
    return { operator: 'counted' };
  }

  return {
    sendDemoProofs: () => run(async () => {
      const month = current();
      const { periodId } = month;
      if (month.step !== 'demo-proofs') throw new Error('Fund the month before sending the demonstration proofs');
      let period = await refresh(periodId);
      for (const credential of loadVisit(store).demoCrew) {
        const pending = current().paymentTx?.operation;
        const hasRoom = period.cupos - period.count > 1;
        if (!hasRoom && !pending?.startsWith('submit:')) break;
        const id = credential.certificationId;
        if (current().countedBy?.includes(id) || credential.equipo !== period.equipo || !(period.mascara & (1 << credential.programa))) continue;
        const root = await chain.root(period.issuer);
        if (root === null) throw new Error('The period issuer has no credential root');
        const contexto = await chain.context(periodId);
        const generated = await generateProof({ certificationId: id, root, equipo: period.equipo, mascara: period.mascara,
          fechaControl: period.fecha_control, contexto }, { store, ...artifacts });
        if (!hasRoom) {
          if (pending === 'submit:' + generated.nullifier && await chain.submissionCounted(periodId, generated.nullifier)) {
            recordCounted(periodId, id, generated.nullifier);
          }
          continue;
        }
        const result = await verifyPresentation({ ...generated, expected: { root, equipo: period.equipo, mascara: period.mascara,
          fechaControl: period.fecha_control, contexto } });
        if (result.status !== 'verified') throw new Error('The demonstration proof failed kernel verification: ' + result.status);
        await submitProof(periodId, id, generated.proof, generated.nullifier);
        period = await refresh(periodId);
      }
      return { count: period.count, approved: period.approved };
    }),
    sendProofs: () => run(async () => {
      const month = current();
      if (month.step !== 'done') throw new Error('Finish creating the month before sending proofs');
      const outcome = await sendOperator(month);
      return { ...await approve(month.periodId, 'contractor'), ...outcome };
    }),
    requestApproval: () => run(async () => {
      const month = current();
      if (month.step !== 'done') throw new Error('Finish creating the month before requesting approval');
      const status = await approve(month.periodId, 'principal');
      if (!status.approved) throw new Error('The month still has open slots');
    }),
  };
}
