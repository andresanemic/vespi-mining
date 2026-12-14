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

/** La señal del día: protagonista del Inicio de la jefatura. `ancla` la marca como lugar de la bienvenida. */
export function SenalDelDia({ rotulo = 'Señal del día', principal = true }: { rotulo?: string; principal?: boolean }) {
  const { abrir } = useMaqueta();
  const { senales, revisadas } = useSenales();
  const revisar = useRevisar();
  const [senal] = senales;
  const huella = revisadas[0];
  if (!senal && !huella) return null;
  return <>
    {senal && <section className="m2-senal" aria-label={rotulo} data-ancla={principal ? 'protagonista' : undefined} data-principal={principal || undefined}>
      <p className="m2-senal-rotulo">{rotulo}</p>
      <p className="m2-senal-frase">{senal.frase}</p>
      <p className="m2-senal-porque">{senal.porQue}</p>
      <div className="m2-senal-acciones">
        {principal ? <button type="button" className="mobile-action v-accion" onClick={() => revisar(senal)}>Revisar<CaretRight aria-hidden="true" size={18} /></button>
          : <button type="button" className="m2-texto" onClick={() => revisar(senal)}>Revisar<CaretRight aria-hidden="true" size={16} /></button>}
        {senales.length > 1 && <button type="button" className="m2-texto" onClick={() => abrir('senales')}>{otras(senales.length - 1)}</button>}
      </div>
    </section>}
    {huella && <p className="m2-senal-huella">
      {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
      <img src={ABEJAS.revisado} alt="" width={40} height={40} decoding="async" />
      <span><strong>Revisado</strong> {huella.frase}</span>
    </p>}
  </>;
}

/** Todas las señales de la persona, cada una con su porqué, y debajo lo ya revisado. */
export function HojaSenales({ onCerrar }: { onCerrar: () => void }) {
  const { aMano } = useMaqueta();
  const { senales, revisadas } = useSenales();
  const revisar = useRevisar();
  return <Hoja titulo="Señales" animar={aMano} onCerrar={onCerrar}>
    {senales.length ? <ul className="v-filas">{senales.map(s => <li key={s.id} className="v-fila">
      <FilaEstado marca="pendiente" texto={s.frase} nota={s.porQue} alTocar={() => revisar(s)} />
    </li>)}</ul> : <p className="v-vacio">No hay señales por revisar.</p>}
    {revisadas.length > 0 && <section className="m2-seccion" aria-labelledby="m2-senales-revisadas">
      <h3 id="m2-senales-revisadas">Revisadas</h3>
      <ul className="m2-lista-simple">{revisadas.map(s => <li key={s.id}>{s.frase}</li>)}</ul>
    </section>}
  </Hoja>;
}
