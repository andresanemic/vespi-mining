'use client';

import { useRef, useState } from 'react';
import { Eye, LockSimple } from '@phosphor-icons/react';
import { EQUIPOS, equipoDe } from '@/lib/chain/catalog';
import { handedFor, handProof } from '@/lib/chain/proof';
import { useLang } from '@/lib/i18n';
import type { Recibo } from '@/lib/lab/three-step';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { pasesActuales } from '@/lib/lab/v2/indicadores';
import Hoja from '../Hoja';
import AvisoDemo from '../comun/AvisoDemo';
import MomentoPrueba from '../comun/MomentoPrueba';
import { reiniciarVisita, visitCredential } from '../comun/firmas';
import { NextRole } from '../payment/PaymentParts';
import { usePayment } from '../payment/usePayment';
import { confirmProofRoot, paymentProofRequest, prepareProof, proofProblem, RAMP, type GeneratedProof } from '../comun/proofFlow';
import { conHora, dia, textoVigencia } from '../formato';
import { useMaqueta, useReiniciar } from '../useMaqueta';
import { PROOF_COPY, type ProofStatus } from './proofCopy';

type State = { status: ProofStatus; since?: number; proof?: GeneratedProof };
const isoDate = (date: number) => String(date).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
const busy = (state?: ProofStatus) => state === 'preparing' || state === 'generating' || state === 'checking';

function errorStatus(error: unknown): ProofStatus {
  switch (proofProblem(error)) {
    case 'no-credential': return 'no-credential';
    case 'wrong-equipment': return 'equipment';
    case 'program-not-accepted': return 'program';
    case 'not-current': return 'expired';
    case 'revoked':
    case 'credential-revoked': return 'revoked';
    case 'root-changed': return 'registry-updated';
    case 'bad-request': return 'unavailable';
    case 'restart': return 'restart';
    case 'network': return 'network';
    case 'key-load':
    case 'key-unavailable':
    case 'artifact-load': return 'download';
    case 'rejected': return 'rejected';
    default: return 'device';
  }
}

export default function ProbarSinMostrar({ receipt, onClose }: { receipt: Recibo; onClose: () => void }) {
  const { estado, personaId, lista, abrir, ir, aMano } = useMaqueta();
  const restart = useReiniciar();
  const { clear } = usePayment();
  const lang = useLang();
  const t = PROOF_COPY[lang];
  const [gateSelected, setGateSelected] = useState(false);
  const [result, setResult] = useState<State>();
  const [confirmRestart, setConfirmRestart] = useState(false);
  const running = useRef(false);
  const id = receipt.id;
  const credential = lista ? visitCredential(id) : null;
  const pass = pasesActuales(estado).find(p => p.reciboId === id);
  const request = lista ? paymentProofRequest() : undefined;
  const period = request?.certificationId === id ? request : undefined;
  const target = gateSelected ? RAMP : period;
  const payment = target && 'periodId' in target ? target : undefined;
  const handed = payment && handedFor(sessionStorage, payment.periodId)?.certificationId === id;
  const paymentStatus = payment?.certificationId === id ? payment.status : undefined;
  const localStatus = estado.calidad[id]?.estado === 'anulada' || credential?.confirmed === 'revoked' ? 'revoked'
    : !pass || textoVigencia(pass.vence).estado === 'vencido' ? 'expired'
    : !credential ? 'no-credential'
    : undefined;
  const status = localStatus === 'revoked' ? 'revoked'
    : paymentStatus?.state === 'counted' ? 'counted'
    : localStatus ?? result?.status ?? paymentStatus?.state ?? (handed ? 'handed' : undefined);
  const equipment = etiqueta('equipo', target ? EQUIPOS[target.equipo] : receipt.equipo, lang);
  const date = isoDate(target?.fecha ?? RAMP.fecha);
  const since = status === 'waiting' && paymentStatus?.state === 'waiting' ? paymentStatus.since : result?.since;
  const waiting = busy(status) || status === 'waiting';
  const showDisclosure = !status || status === 'no-credential'
    || (!waiting && ['rejected', 'registry-updated', 'device', 'download', 'network', 'unavailable'].includes(status));

  async function generate(since: number) {
    if (!target || running.current) return;
    running.current = true;
    setResult({ status: 'preparing', since });
    try {
      const proof = await prepareProof(id, target, status => setResult({ status, since }));
      setResult({ status: 'gate' in target ? 'gate-ready' : 'ready', proof });
    } catch (error) {
      setResult({ status: errorStatus(error) });
    } finally { running.current = false; }
  }

  async function hand(since: number) {
    const proof = result?.proof;
    if (!payment || !proof || running.current) return;
    running.current = true;
    setResult({ status: 'checking', since });
    try {
      await confirmProofRoot(id, proof);
      const currentRequest = paymentProofRequest();
      if (currentRequest?.periodId !== payment.periodId || currentRequest.certificationId !== id) {
        setResult({ status: 'unavailable' });
        return;
      }
      handProof(sessionStorage, payment.periodId, id, proof);
      clear();
      setResult({ status: 'handed' });
    } catch (error) {
      setResult({ status: errorStatus(error) });
    } finally { running.current = false; }
  }

  const anotherCredential = lista && pasesActuales(estado).find(p => p.personaId === personaId && p.reciboId !== id
    && textoVigencia(p.vence).estado !== 'vencido' && visitCredential(p.reciboId));
  const primary = status === 'no-credential' ? (anotherCredential ? 'viewVisit' : 'requestEvaluation')
    : status === 'expired' ? 'renew'
    : status === 'revoked' ? 'requestEvaluation'
    : status === 'restart' ? 'restart'
    : status === 'ready' ? 'hand'
    : status === 'registry-updated' || status === 'rejected' ? 'regenerate'
    : status === 'device' || status === 'download' || status === 'network' || status === 'unavailable' ? 'retry'
    : !status && target ? 'generate'
    : undefined;
  async function act(action: NonNullable<typeof primary>, since: number) {
    switch (action) {
      case 'viewVisit': if (anotherCredential) abrir('proof:' + anotherCredential.reciboId); return;
      case 'requestEvaluation': ir('instruccion', 'solicitar'); return;
      case 'renew': abrir('renovar:' + id); return;
      case 'hand': await hand(since); return;
      case 'restart':
        if (!confirmRestart) { setConfirmRestart(true); return; }
        if (running.current) return;
        running.current = true;
        try { await reiniciarVisita(); restart(); ir('inicio'); }
        finally { running.current = false; }
        return;
      default: await generate(since);
    }
  }
  const offerGate = !localStatus && !gateSelected && !busy(status) && status !== 'restart'
    && equipoDe(receipt.equipo) === RAMP.equipo;
  const selectGate = (selected: boolean) => { setResult(undefined); setGateSelected(selected); };

  return <Hoja titulo={t.title} onCerrar={onClose} puedeCerrar={() => !running.current} animar={aMano} ancho="amplio" className="m2-proof-sheet">
    {target && <AvisoDemo />}
    {target ? <div className="m2-proof-request">
      <span className="m2-nota">{t.askedBy}</span>
      <strong>{payment ? t.contractor : t.site}</strong>
      <span>{payment ? t.paymentPurpose : t.gatePurpose}</span>
      <span className="m2-nota">{t.openUntil} {dia(payment?.deadline ?? date, lang)}</span>
    </div> : <p className="m2-proof-no-request">{t.noRequest}</p>}
    <MomentoPrueba counted={status === 'counted'} />
    <div data-proof-state={status ?? (target ? 'requested' : 'no-request')} data-proof-ms={result?.proof?.ms} role="status" aria-atomic="true">
      {status && status !== 'counted' && <p className="m2-proof-status">
        {confirmRestart && status === 'restart' ? t.confirmRestart : t.status[status]}
        {waiting && since !== undefined && <> {t.since} <time dateTime={new Date(since).toISOString()}>{conHora(new Date(since).toISOString(), lang)}</time>.</>}
      </p>}
    </div>
    {showDisclosure && <div className="m2-ficha-grupos">
      <section className="m2-ficha-grupo" data-grupo="area">
        <h3 className="m2-ficha-grupo-titulo"><Eye aria-hidden="true" size={20} /><strong>{t.shown}</strong></h3>
        <ul className="m2-proof-list">
          <li>{equipment}</li>
          <li>{t.validOn} {dia(date, lang)}</li>
          <li>{t.site} · {gateSelected ? t.ramp : t.period}</li>
        </ul>
      </section>
      <section className="m2-ficha-grupo" data-grupo="privado">
        <h3 className="m2-ficha-grupo-titulo"><LockSimple aria-hidden="true" size={20} /><strong>{t.kept}</strong></h3>
        <ul className="m2-proof-list">{t.keptItems.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
    </div>}
    {primary && <button type="button" className="mobile-action m2-proof-action" onClick={() => void act(primary, Date.now())}>{t[primary]}</button>}
    {offerGate && <button type="button" className={payment ? 'mobile-text-action' : 'mobile-action m2-proof-action'} onClick={() => selectGate(true)}>{t.door}</button>}
    {status === 'handed' && <NextRole role="contratista" section="dotacion" />}
    {gateSelected && period && !busy(status) && <button type="button" className="mobile-text-action" onClick={() => selectGate(false)}>{t.backToRequest}</button>}
    {!status && target && <p className="m2-nota">{t.onDevice}</p>}
  </Hoja>;
}
