'use client';

import { useState } from 'react';
import { useLang } from '@/lib/i18n';
import { EQUIPOS, PROGRAMAS } from '@/lib/chain/catalog';
import { approvalAction } from '@/lib/chain/month';
import { principalView } from '@/lib/chain/views';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import AvisoDemo from '../comun/AvisoDemo';
import Titulo from '../comun/Titulo';
import { COMPANIES, usePaymentCopy } from '../payment/paymentCopy';
import { Coverage, NextRole, PaymentAction, WaitStatus } from '../payment/PaymentParts';
import { hasVisitCredential, usePayment } from '../payment/usePayment';
import MonthSetup from '../payment/MonthSetup';

export default function Payments() {
  const { visit, notice, approve, release, refresh } = usePayment();
  const [setup, setSetup] = useState(false);
  const t = usePaymentCopy();
  const lang = useLang();
  const { cubiertos, cupos, pago, monto, escrowUrl } = principalView(null, visit);
  const month = visit.month;
  const ready = month?.step === 'done';
  const handed = month?.periodId && !!visit.presentations?.[month.periodId.toLowerCase()];
  const busy = !!notice?.since;
  const operation = notice?.op;
  const status = { none: '', held: t.held, approved: t.approved, released: t.released }[pago];
  const feedback = operation === 'approve' ? [t.waitApproval, t.approvalError]
    : operation === 'release' ? [t.releasing, t.releaseError]
    : operation === 'refresh' ? [t.checking, t.refreshError] : null;

  return <>
    {!setup && <AvisoDemo />}
    <Titulo sobre={COMPANIES.principal}>{t.payments}</Titulo>
    <section className="v-bloque payment-block" aria-label={t.slots}>
      <Coverage count={cubiertos} slots={cupos} />
      {month && <dl className="m2-datos-grilla">
        <div><dt>{t.equipment}</dt><dd>{etiqueta('equipo', EQUIPOS[month.equipo], lang)}</dd></div>
        <div><dt>{t.programs}</dt><dd>{Object.entries(PROGRAMAS).filter(([id]) => month.mascara & (1 << Number(id))).map(([, name]) => name).join(', ')}</dd></div>
        <div><dt>{t.date}</dt><dd>{t.controlDate}</dd></div>
        <div><dt>{t.amount}</dt><dd>{[monto, status].filter(Boolean).join(' · ') || t.steps[month.step]}</dd></div>
      </dl>}
      {feedback && notice?.since && <WaitStatus since={notice.since}>{feedback[0]}</WaitStatus>}
      {feedback && notice?.message === 'failed' && <p role="alert" className="m2-error">{feedback[1]}</p>}
      {pago === 'released' ? <p>{t.done}</p>
        : !month && !hasVisitCredential(visit) ? <NextRole role="operador" section="instruccion">{t.needCredential}</NextRole>
        : !ready ? <PaymentAction onClick={() => setSetup(true)} disabled={busy}>{month ? t.resume : t.open}</PaymentAction>
        : pago === 'approved' ? <PaymentAction onClick={() => void release()} disabled={busy}>{t.release(monto)}</PaymentAction>
        : approvalAction(month) === 'contract' ? <PaymentAction onClick={() => void approve()} disabled={busy}>{t.retryApproval}</PaymentAction>
        : handed ? <NextRole role="contratista" section="dotacion">{t.contractorNext}</NextRole>
        : <NextRole role="operador" section="autorizaciones">{t.waitCoverage}</NextRole>}
      {ready && <div className="payment-links">
        <a className="m2-texto" href={escrowUrl} target="_blank" rel="noreferrer">{t.viewer}</a>
        {month.releaseTx && <a className="m2-texto" href={'https://stellar.expert/explorer/testnet/tx/' + encodeURIComponent(month.releaseTx)} target="_blank" rel="noreferrer">{t.receipt}</a>}
        {pago !== 'released' && <button className="m2-texto" type="button" disabled={busy} onClick={() => void refresh()}>{t.refresh}</button>}
      </div>}
    </section>
    {setup && <MonthSetup onClose={() => setSetup(false)} />}
  </>;
}
