'use client';

import { CheckCircle } from '@phosphor-icons/react';
import { personasV2 } from '@/lib/lab/v2/datos';
import { contractorView } from '@/lib/chain/views';
import AvisoDemo from '../comun/AvisoDemo';
import Titulo from '../comun/Titulo';
import { COMPANIES, usePaymentCopy } from '../payment/paymentCopy';
import { Coverage, NextRole, PaymentAction, WaitStatus } from '../payment/PaymentParts';
import { usePayment } from '../payment/usePayment';
import { useMaqueta } from '../useMaqueta';

const transport = personasV2.filter(person => person.rol === 'operador' && person.area === 'Transporte');

export default function Crew() {
  const { visit, notice, send } = usePayment();
  const t = usePaymentCopy();
  const { estado } = useMaqueta();
  const month = visit.month;
  const receipt = estado.recibos.find(({ id }) => id === month?.operatorId);
  const operatorId = month?.operatorId ? receipt?.alumnoId : 'alumno-1';
  const operator = personasV2.find(person => person.id === operatorId);
  const demo = transport.filter(person => person.id !== operatorId).slice(0, 2);
  const roster = demo.map((person, index) => ({ id: visit.demoCrew[index]?.certificationId ?? '', nombre: person.nombre }));
  roster.push({ id: month?.operatorId ?? '', nombre: operator?.nombre ?? t.operator });
  const { crew, cubiertos, cupos } = contractorView({ crew: roster }, visit);
  const feedback = notice?.op === 'send' ? notice : undefined;
  const waiting = feedback?.since;
  const requested = month?.step === 'done' && month.operatorId;
  const handoff = month?.periodId && visit.presentations?.[month.periodId.toLowerCase()]?.certificationId === month.operatorId;
  const needsOperator = requested && (feedback?.message === 'renew-proof' || (feedback?.message === 'not-handed' && !handoff));
  return <>
    <AvisoDemo />
    <Titulo sobre={COMPANIES.contractor}>{t.crew}</Titulo>
    <section className="v-bloque payment-block">
      <Coverage count={cubiertos} slots={cupos} equipment={month?.equipo} />
      <ul className="v-filas payment-roster">
        {crew.map(({ nombre, estado }, index) => <li className="v-fila" key={nombre} data-proof-sent={estado === 'sent' || undefined}>
          <span><strong>{nombre}</strong>{index < demo.length && <small className="m2-nota">{t.demoProof}</small>}</span>
          <span>{estado === 'sent' && <CheckCircle size={18} weight="fill" aria-hidden="true" />}{estado === 'sent' ? t.sent : t.missing}</span>
        </li>)}
      </ul>
      <p className="m2-nota">{t.demoCrew}</p>
      {waiting && <WaitStatus since={waiting}>{t.sending}</WaitStatus>}
      {feedback?.message === 'failed' && <p role="alert" className="m2-error">{t.sendError}</p>}
      {month?.released ? <p>{t.done}</p>
        : month?.step !== 'done' ? <NextRole role="mandante" section="pagos">{t.noMonth}</NextRole>
        : month.approved || cubiertos >= cupos ? <NextRole role="mandante" section="pagos">{month.approved ? t.principalNext : t.approvalNext}</NextRole>
        : <>
          {!waiting && needsOperator && <NextRole role="operador" section="autorizaciones" detail={'proof:' + requested}>
            {feedback?.message === 'renew-proof' ? t.needNewProof : t.notHanded}
          </NextRole>}
          {!needsOperator &&
            <PaymentAction onClick={() => void send()} disabled={!!notice?.since}>{t.send}</PaymentAction>}
        </>}
    </section>
  </>;
}
