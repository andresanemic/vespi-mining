'use client';

// Las señales en pantalla. Una señal a la vez: una frase, los números
// que la explican y «Revisar», que lleva al lugar del asunto. Las demás quedan a un toque. Revisar deja huella: la
// abeja estampa «Revisado» sobre la frase que se revisó. La app señala dónde mirar; no acusa ni decide.
// Estructura de referencia: la bandeja de Football Manager (dice qué necesita atención) y el saludo que dice el paso
// de ahora de la referencia 04. No se copia su forma ni su texto.
import FilaEstado from '../FilaEstado';
import { CaretRight } from '@phosphor-icons/react';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { senalesPara, senalesRevisadasDe, type Senal } from '@/lib/lab/v2/senales';
import { ABEJAS } from '../arte';
import Hoja from '../Hoja';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

/** Marca la señal como revisada y lleva a su lugar. */
export function useRevisar() {
  const { despachar, ir } = useMaqueta();
  return (senal: Senal) => { if (despachar({ tipo: 'revisarSenal', senalId: senal.id })) ir(senal.destino.seccion, senal.destino.detalle ?? null); };
}

export function useSenales() {
  const { estado, personaId, lista } = useMaqueta();
  const senales = lista ? senalesPara(personaId, estado, FECHA_MAQUETA) : [];
  const revisadas = lista ? senalesRevisadasDe(personaId, estado, FECHA_MAQUETA) : [];
  return { senales, revisadas };
}

const otras = (n: number) => n === 1 ? 'Otra señal' : `Otras ${n} señales`;
const es = { otras, senalDelDia: 'Señal del día', revisar: 'Revisar', revisado: 'Revisado', senales: 'Señales', sinSenales: 'No hay señales por revisar.', revisadas: 'Revisadas' };
const en: typeof es = {
  otras: (n: number) => n === 1 ? 'One more signal' : `${n} more signals`, senalDelDia: 'Signal of the day', revisar: 'Review', revisado: 'Reviewed',
  senales: 'Signals', sinSenales: 'There are no signals to review.', revisadas: 'Reviewed',
};
const COPY: Record<Lang, typeof es> = { es, en };

/** La señal del día: protagonista del Inicio de la jefatura. `ancla` la marca como lugar de la bienvenida. */
export function SenalDelDia({ rotulo: rotuloDado, principal = true }: { rotulo?: string; principal?: boolean }) {
  const { abrir } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const rotulo = rotuloDado ?? t.senalDelDia;
  const { senales, revisadas } = useSenales();
  const revisar = useRevisar();
  const [senal] = senales;
  const huella = revisadas[0];
  if (!senal && !huella) return null;
  return <>
    {senal && <section className="m2-senal" aria-label={rotulo} data-ancla={principal ? 'protagonista' : undefined} data-principal={principal || undefined}>
      <p className="m2-senal-rotulo">{rotulo}</p>
      <p className="m2-senal-frase">{mensaje(senal.frase, lang)}</p>
      <p className="m2-senal-porque">{mensaje(senal.porQue, lang)}</p>
      <div className="m2-senal-acciones">
        {principal ? <button type="button" className="mobile-action v-accion" onClick={() => revisar(senal)}>{t.revisar}<CaretRight aria-hidden="true" size={18} /></button>
          : <button type="button" className="m2-texto" onClick={() => revisar(senal)}>{t.revisar}<CaretRight aria-hidden="true" size={16} /></button>}
        {senales.length > 1 && <button type="button" className="m2-texto" onClick={() => abrir('senales')}>{t.otras(senales.length - 1)}</button>}
      </div>
    </section>}
    {huella && <p className="m2-senal-huella">
      {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
      <img src={ABEJAS.revisado} alt="" width={40} height={40} decoding="async" />
      <span><strong>{t.revisado}</strong> {mensaje(huella.frase, lang)}</span>
    </p>}
  </>;
}

/** Todas las señales de la persona, cada una con su porqué, y debajo lo ya revisado. */
export function HojaSenales({ onCerrar }: { onCerrar: () => void }) {
  const { aMano } = useMaqueta();
  const { senales, revisadas } = useSenales();
  const revisar = useRevisar();
  const lang = useLang();
  const t = COPY[lang];
  return <Hoja titulo={t.senales} animar={aMano} onCerrar={onCerrar}>
    {senales.length ? <ul className="v-filas">{senales.map(s => <li key={s.id} className="v-fila">
      <FilaEstado marca="pendiente" texto={mensaje(s.frase, lang)} nota={mensaje(s.porQue, lang)} alTocar={() => revisar(s)} />
    </li>)}</ul> : <p className="v-vacio">{t.sinSenales}</p>}
    {revisadas.length > 0 && <section className="m2-seccion" aria-labelledby="m2-senales-revisadas">
      <h3 id="m2-senales-revisadas">{t.revisadas}</h3>
      <ul className="m2-lista-simple">{revisadas.map(s => <li key={s.id}>{mensaje(s.frase, lang)}</li>)}</ul>
    </section>}
  </Hoja>;
}
