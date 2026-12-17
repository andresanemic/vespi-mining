import { useState } from 'react';
import { useLang } from '@/lib/i18n';
import { EQUIPOS, PROGRAMAS } from '@/lib/chain/catalog';
import type { Equipo, Programa } from '@/lib/chain/visit';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import Hoja from '../Hoja';
import AvisoDemo from '../comun/AvisoDemo';
import { usePaymentCopy } from './paymentCopy';
import { WaitStatus } from './PaymentParts';
import { slotCoverage, usePayment } from './usePayment';

export default function MonthSetup({ onClose }: { onClose: () => void }) {
  const { create, visit, notice } = usePayment();
  const { month } = visit;
  const t = usePaymentCopy();
  const lang = useLang();
  const [equipment, setEquipment] = useState<Equipo | ''>(month?.equipo ?? '');
  const [quantity, setQuantity] = useState(month ? String(month.cupos) : '');
  const [programs, setPrograms] = useState(month?.mascara ?? 0);
  const [error, setError] = useState('');
  const status = notice?.op === 'create' ? notice : undefined;
  const waiting = status?.since;
  const step = status?.step ?? month?.step;
  const locked = !!month || !!waiting;

  return <Hoja titulo={waiting ? t.creating : t.slots} animar onCerrar={onClose} puedeCerrar={() => !waiting}>
    <AvisoDemo />
    <form className="m2-formulario payment-form" onSubmit={async event => {
      event.preventDefault();
      if (!equipment) { setError(t.requireEquipment); return; }
      const count = Number(quantity);
      if (!Number.isInteger(count) || count < 1) { setError(t.requireQuantity); return; }
      if (!programs) { setError(t.requiredPrograms); return; }
      const slots = { equipo: equipment, cantidad: count, mascara: programs };
      if (!month) {
        const result = slotCoverage(slots, visit);
        if (!result.ok) {
          setError({ equipment: t.equipmentUnavailable, 'too-many': t.quantityUnavailable, programs: t.programsUnavailable }[result.reason]);
          return;
        }
      }
      setError('');
      if (await create(slots)) onClose();
    }}>
      <p className="m2-nota">{t.setupHint}</p>
      <label className="m2-campo">{t.equipment}
        <select value={equipment} onChange={event => setEquipment(event.target.value ? Number(event.target.value) as Equipo : '')} disabled={locked}>
          <option value="">{t.requireEquipment}</option>
          {Object.entries(EQUIPOS).map(([id, name]) => <option key={id} value={id}>{etiqueta('equipo', name, lang)}</option>)}
        </select>
      </label>
      <label className="m2-campo">{t.quantity}
        <input value={quantity} onChange={event => setQuantity(event.target.value)} inputMode="numeric" disabled={locked} />
      </label>
      <fieldset disabled={locked}>
        <legend>{t.programs}</legend>
        {Object.entries(PROGRAMAS).map(([id, name]) => {
          const bit = 1 << (Number(id) as Programa);
          return <label key={id}><input type="checkbox" checked={!!(programs & bit)} onChange={() => setPrograms(value => value ^ bit)} />{name}</label>;
        })}
      </fieldset>
      <p className="m2-nota">{t.date} · {t.controlDate}</p>
      {waiting && <WaitStatus since={waiting}>{step ? t.steps[step] : t.creating}.</WaitStatus>}
      {error && <p role="alert" className="m2-error">{error}</p>}
      {status?.message === 'failed' && <p role="alert" className="m2-error">{t.stepFailed(t.steps[step ?? 'accounts'])}</p>}
      <button className="mobile-action v-accion" type="submit" disabled={!!waiting}>{month ? t.resume : t.create}</button>
    </form>
  </Hoja>;
}
