'use client';

import { CheckCircle, Circle, Hourglass } from '@phosphor-icons/react';
import { principalView } from '@/lib/chain/views';
import { useMaqueta } from '../useMaqueta';
import { COMPANIES, usePaymentCopy } from '../payment/paymentCopy';
import { NextRole, PaymentAction, PaymentHome } from '../payment/PaymentParts';
import { hasVisitCredential, usePayment } from '../payment/usePayment';

export default function PrincipalHome() {
  const { ir } = useMaqueta();
  const { visit } = usePayment();
  const t = usePaymentCopy();
  const { pago, cubiertos, cupos, monto } = principalView(null, visit);
  const month = visit.month;
  const ready = month?.step === 'done';
  const covered = cupos > 0 && cubiertos >= cupos;
  const handed = month?.periodId && !!visit.presentations?.[month.periodId.toLowerCase()];
  const labels = [t.held, t.coveredStep, t.approved, t.released];
  const statuses = [pago !== 'none', covered, pago === 'approved' || pago === 'released', pago === 'released'];
  const current = statuses.lastIndexOf(true);
  return <PaymentHome company={COMPANIES.principal}>
    {monto && <p className="payment-count">{monto} · {labels[current] ?? t.payments}</p>}
    <ol className="payment-path" aria-label={t.payments}>
      {labels.map((label, index) => {
        const Icon = index === current && pago !== 'released' ? Hourglass : statuses[index] ? CheckCircle : Circle;
        return <li key={label} aria-current={index === current ? 'step' : undefined} data-complete={statuses[index] || undefined}>
          <Icon aria-hidden="true" size={20} />{label}
        </li>;
      })}
    </ol>
    {pago === 'released' ? <p className="m2-camino-frase">{t.done}</p>
      : !month && !hasVisitCredential(visit) ? <NextRole role="operador" section="instruccion">{t.needCredential}</NextRole>
      : ready && !covered && !handed ? <NextRole role="operador" section="autorizaciones">{t.waitCoverage}</NextRole>
      : ready && !covered ? <NextRole role="contratista" section="dotacion">{t.contractorNext}</NextRole>
      : <PaymentAction onClick={() => ir('pagos')}>{t.viewPayments}</PaymentAction>}
  </PaymentHome>;
}
