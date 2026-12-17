'use client';

import { contractorView } from '@/lib/chain/views';
import { useMaqueta } from '../useMaqueta';
import { COMPANIES, usePaymentCopy } from '../payment/paymentCopy';
import { Coverage, NextRole, PaymentAction, PaymentHome } from '../payment/PaymentParts';
import { usePayment } from '../payment/usePayment';

export default function ContractorHome() {
  const { ir } = useMaqueta();
  const { visit } = usePayment();
  const t = usePaymentCopy();
  const { cubiertos, cupos } = contractorView({ crew: [] }, visit);
  const month = visit.month;
  return <PaymentHome company={COMPANIES.contractor}>
    <Coverage count={cubiertos} slots={cupos} equipment={month?.equipo} />
    {month?.released ? <p className="m2-camino-frase">{t.done}</p>
      : month?.approved ? <NextRole role="mandante" section="pagos">{t.principalNext}</NextRole>
      : month?.step === 'done' ? <PaymentAction onClick={() => ir('dotacion')}>{t.viewCrew}</PaymentAction>
      : <NextRole role="mandante" section="pagos">{t.noMonth}</NextRole>}
  </PaymentHome>;
}
