'use client';

// «Instrucción»: programa y área, «Solicitar evaluación», evaluaciones pendientes con el avance como
// estado (no como tarea del operador), cierre de brechas, evaluaciones anteriores y documentos del grupo.
// Lista de cinco pasos con paso actual: base EvaluacionEtapas.tsx:36-44 de la V1 (iconos check, reloj y
// círculo por paso).
import Ayuda from '../comun/Ayuda';
import { CheckCircle, Circle, Clock } from '@phosphor-icons/react';
import { camposEtapa } from '@/lib/lab/colaboracion';
import { siguienteRol, type Recibo } from '@/lib/lab/three-step';
import { paraPersona } from '@/lib/lab/v2/material';
import { enManosDe } from '@/lib/lab/v2/tramite';
import type { EstadoMaqueta } from '@/lib/lab/v2/tipos';
import Titulo from '../comun/Titulo';
import FilaEstado from '../FilaEstado';
import { dia, nombre, persona as buscarPersona } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';

export function AvanceEtapas({ estado, recibo }: { estado: EstadoMaqueta; recibo: Recibo }) {
  const etapas = estado.etapas[recibo.id] ?? { teorica: 0, practica: 0 };
  return <div className="m2-evaluacion-etapas">
    {(['teorica', 'practica'] as const).map(etapa => {
      const hechos = etapas[etapa];
      const titulo = etapa === 'teorica' ? 'Teórica' : 'Práctica';
      return <div key={etapa} className="m2-evaluacion-etapa">
        <p><strong>{titulo}: {hechos === 5 ? 'cerrada' : `paso ${Math.min(hechos + 1, 5)} de 5`}</strong></p>
        <ol className="m2-pasos-evaluacion" aria-label={'Pasos de la etapa ' + titulo}>
          {camposEtapa.map((campo, i) => {
            const Icono = i < hechos ? CheckCircle : i === hechos ? Clock : Circle;
            return <li key={campo} aria-current={i === hechos ? 'step' : undefined} data-estado={i < hechos ? 'hecho' : i === hechos ? 'actual' : 'pendiente'}>
              <Icono size={18} weight={i < hechos ? 'fill' : 'regular'} aria-hidden="true" />
              <span>{campo}{i < hechos ? '' : i === hechos ? ' · en curso' : ''}</span>
            </li>;
          })}
        </ol>
      </div>;
    })}
  </div>;
}

function estadoPedido(estado: EstadoMaqueta, recibo: Recibo) {
  const solicitud = estado.solicitudes.find(s => s.recibo.id === recibo.id);
  const turno = siguienteRol(recibo);
  if (recibo.devoluciones?.length && turno === 'instructor') return 'Devuelto al instructor';
  if (!solicitud?.decision) return 'Esperando que el instructor acepte la solicitud';
  if (turno === 'instructor') return 'En evaluación';
  if (turno === 'jefatura') return 'Esperando la validación de la jefatura';
  return '';
}

/** Con quién está el trámite y desde cuándo, contando desde su último hecho. */
function conQuien(estado: EstadoMaqueta, recibo: Recibo) {
  const manos = enManosDe(recibo, estado);
  return manos ? `Con ${nombre(manos.personaId)} desde el ${dia(manos.desde)}` : '';
}

export default function Instruccion() {
  const { estado, personaId, abrir } = useMaqueta();
  const persona = buscarPersona(personaId);
  const programa = estado.asignados[personaId]?.programa;
  const propios = estado.recibos.filter(r => r.alumnoId === personaId && !estado.cierres.some(c => c.reciboId === r.id));
  // Las que terminaron sin certificado: rechazadas por el instructor o cerradas con motivo.
  const sinCertificar = estado.recibos.filter(r => r.alumnoId === personaId).flatMap(r => {
    const cierre = estado.cierres.find(c => c.reciboId === r.id);
    const decision = estado.solicitudes.find(s => s.recibo.id === r.id)?.decision;
    const motivo = cierre ? [cierre.motivo, cierre.nota].filter(Boolean).join(': ') : decision?.estado === 'rechazada' ? decision.motivo : null;
    return motivo ? [{ recibo: r, motivo }] : [];
  });
  const enCurso = propios.filter(r => siguienteRol(r) && !estado.solicitudes.find(s => s.recibo.id === r.id && s.decision?.estado === 'rechazada'));
  const anteriores = propios.filter(r => !siguienteRol(r));
  const brechas = Object.entries(estado.brechas).filter(([id]) => propios.some(r => r.id === id));
  const documentos = persona ? estado.materiales.filter(m => paraPersona(m.destino, persona)) : [];
  return <>
    <Titulo>Instrucción</Titulo>
    <section className="m2-seccion" aria-labelledby="m2-programa">
      <h2 id="m2-programa">Programa {programa ?? 'sin asignar'}</h2>
      <button type="button" className="mobile-action" onClick={() => abrir('solicitar')}>Solicitar evaluación</button>
    </section>

    <section className="m2-seccion" aria-labelledby="m2-pendientes-eval">
      <h2 id="m2-pendientes-eval">Evaluaciones en curso</h2>
      {enCurso.length ? <ul className="v-filas">{enCurso.map(r => <li key={r.id} className="v-fila m2-evaluacion">
        <FilaEstado marca="pendiente" texto={`${r.programa} · ${r.equipo}`} nota={`${conQuien(estado, r)} · ${estadoPedido(estado, r)}`}
          alTocar={() => abrir('certificado:' + r.id)} />
        {r.devoluciones?.length && siguienteRol(r) === 'instructor' ? <div className="m2-motivo">
          <p><strong>Motivo:</strong> {r.devoluciones.at(-1)!.comentario}</p>
          <p className="m2-nota">Tu instructor registra la corrección y certifica otra vez.</p>
        </div> : null}
        {estado.solicitudes.some(s => s.recibo.id === r.id && s.decision?.estado === 'aceptada') && siguienteRol(r) === 'instructor' && <AvanceEtapas estado={estado} recibo={r} />}
      </li>)}</ul> : <p className="v-vacio">No tienes evaluaciones en curso.</p>}
    </section>

    {sinCertificar.length > 0 && <section className="m2-seccion" aria-labelledby="m2-sin-certificar">
      <h2 id="m2-sin-certificar">Solicitudes sin certificar</h2>
      <ul className="v-filas">{sinCertificar.map(({ recibo: r, motivo }) => <li className="v-fila" key={r.id}>
        <FilaEstado marca="neutra" texto={`${r.programa} · ${r.equipo}`} nota={<>Motivo: {motivo} Puedes solicitarla de nuevo.</>} />
      </li>)}</ul>
    </section>}

    {brechas.length > 0 && <section className="m2-seccion" aria-labelledby="m2-brechas">
      <div className="m2-con-ayuda"><h2 id="m2-brechas">Cierre de brechas</h2><Ayuda clave="brecha" /></div>
      <ul className="v-filas">{brechas.map(([id, b]) => <li className="v-fila" key={id}>
        <FilaEstado marca={b.cerrada ? 'ok' : 'alerta'} texto={b.texto} nota={b.cerrada ? 'Brecha cerrada' : 'Brecha abierta'} />
      </li>)}</ul>
    </section>}

    <section className="m2-seccion" aria-labelledby="m2-documentos" id="documentos">
      <h2 id="m2-documentos">Documentos del grupo</h2>
      <ul className="v-filas">{documentos.map(m => {
        const leido = estado.lecturas[m.id]?.includes(personaId);
        return <li className="v-fila" key={m.id}><FilaEstado marca={leido ? 'ok' : 'pendiente'} estado={leido ? 'Leído y confirmado' : 'Sin leer'} texto={m.titulo}
          alTocar={() => abrir('documento:' + m.id)} /></li>;
      })}</ul>
    </section>

    <section className="m2-seccion" aria-labelledby="m2-anteriores">
      <h2 id="m2-anteriores">Evaluaciones anteriores</h2>
      {anteriores.length ? <ul className="v-filas">{anteriores.map(r => <li className="v-fila" key={r.id}>
        <FilaEstado marca="ok" texto={`${r.programa} · ${r.equipo}`}
          nota={estado.calidad[r.id]?.estado === 'anulada' ? `Anulada el ${dia(estado.calidad[r.id].fecha ?? r.pasos[2].fecha!)}. Motivo: ${estado.calidad[r.id].motivo ?? ''}`
            : `Aprobada · validada el ${dia(r.pasos[2].fecha!)} por la jefatura`}
          alTocar={() => abrir('certificado:' + r.id)} />
      </li>)}</ul> : <p className="v-vacio">Todavía no tienes evaluaciones validadas.</p>}
    </section>
    <Accesos titulo="Con tu instructor y tu área" ids={['mensajes', 'necesidades']} />
  </>;
}
