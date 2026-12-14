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
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

const es = {
  teorica: 'Teórica', practica: 'Práctica', cerrada: 'cerrada', pasoDe: (n: number) => `paso ${n} de 5`, pasosDe: (etapa: string) => 'Pasos de la etapa ' + etapa,
  enCurso: ' · en curso', devuelto: 'Devuelto al instructor', esperandoAcepte: 'Esperando que el instructor acepte la solicitud', enEvaluacion: 'En evaluación',
  esperandoValidacion: 'Esperando la validación de la jefatura', con: (quien: string, desde: string) => `Con ${quien} desde el ${desde}`,
  titulo: 'Instrucción', programa: (p: string | undefined) => `Programa ${p ?? 'sin asignar'}`, solicitar: 'Solicitar evaluación', enCursoTitulo: 'Evaluaciones en curso',
  motivo: 'Motivo:', corrige: 'Tu instructor registra la corrección y certifica otra vez.', sinEnCurso: 'No tienes evaluaciones en curso.',
  sinCertificar: 'Solicitudes sin certificar', motivoDeNuevo: (motivo: string) => <>Motivo: {motivo} Puedes solicitarla de nuevo.</>,
  brechas: 'Cierre de brechas', cerradaB: 'Brecha cerrada', abiertaB: 'Brecha abierta', documentos: 'Documentos del grupo', leido: 'Leído y confirmado', sinLeer: 'Sin leer',
  anteriores: 'Evaluaciones anteriores', anuladaEl: (fecha: string, motivo: string) => `Anulada el ${fecha}. Motivo: ${motivo}`,
  aprobada: (fecha: string) => `Aprobada · validada el ${fecha} por la jefatura`, sinAnteriores: 'Todavía no tienes evaluaciones validadas.', conInstructor: 'Con tu instructor y tu área',
};
const en: typeof es = {
  teorica: 'Theory', practica: 'Practical', cerrada: 'closed', pasoDe: (n: number) => `step ${n} of 5`, pasosDe: (etapa: string) => 'Steps of the ' + etapa.toLowerCase() + ' stage',
  enCurso: ' · in progress', devuelto: 'Returned to the instructor', esperandoAcepte: 'Waiting for the instructor to accept the request', enEvaluacion: 'Being evaluated',
  esperandoValidacion: 'Waiting for the supervisor’s validation', con: (quien: string, desde: string) => `With ${quien} since ${desde}`,
  titulo: 'Training', programa: (p: string | undefined) => p ? `${p} program` : 'Program not assigned', solicitar: 'Request evaluation', enCursoTitulo: 'Evaluations in progress',
  motivo: 'Reason:', corrige: 'Your instructor records the correction and certifies again.', sinEnCurso: 'You have no evaluations in progress.',
  sinCertificar: 'Requests not certified', motivoDeNuevo: (motivo: string) => <>Reason: {motivo} You can request it again.</>,
  brechas: 'Closing gaps', cerradaB: 'Gap closed', abiertaB: 'Gap open', documentos: 'Group documents', leido: 'Read and confirmed', sinLeer: 'Unread',
  anteriores: 'Past evaluations', anuladaEl: (fecha: string, motivo: string) => `Revoked on ${fecha}. Reason: ${motivo}`,
  aprobada: (fecha: string) => `Passed · validated on ${fecha} by the supervisor`, sinAnteriores: 'You have no validated evaluations yet.', conInstructor: 'With your instructor and your area',
};
const COPY: Record<Lang, typeof es> = { es, en };

export function AvanceEtapas({ estado, recibo }: { estado: EstadoMaqueta; recibo: Recibo }) {
  const etapas = estado.etapas[recibo.id] ?? { teorica: 0, practica: 0 };
  const lang = useLang();
  const t = COPY[lang];
  return <div className="m2-evaluacion-etapas">
    {(['teorica', 'practica'] as const).map(etapa => {
      const hechos = etapas[etapa];
      const titulo = etapa === 'teorica' ? t.teorica : t.practica;
      return <div key={etapa} className="m2-evaluacion-etapa">
        <p><strong>{titulo}: {hechos === 5 ? t.cerrada : t.pasoDe(Math.min(hechos + 1, 5))}</strong></p>
        <ol className="m2-pasos-evaluacion" aria-label={t.pasosDe(titulo)}>
          {camposEtapa.map((campo, i) => {
            const Icono = i < hechos ? CheckCircle : i === hechos ? Clock : Circle;
            return <li key={campo} aria-current={i === hechos ? 'step' : undefined} data-estado={i < hechos ? 'hecho' : i === hechos ? 'actual' : 'pendiente'}>
              <Icono size={18} weight={i < hechos ? 'fill' : 'regular'} aria-hidden="true" />
              <span>{mensaje(campo, lang)}{i < hechos ? '' : i === hechos ? t.enCurso : ''}</span>
            </li>;
          })}
        </ol>
      </div>;
    })}
  </div>;
}

function estadoPedido(estado: EstadoMaqueta, recibo: Recibo, t: typeof es) {
  const solicitud = estado.solicitudes.find(s => s.recibo.id === recibo.id);
  const turno = siguienteRol(recibo);
  if (recibo.devoluciones?.length && turno === 'instructor') return t.devuelto;
  if (!solicitud?.decision) return t.esperandoAcepte;
  if (turno === 'instructor') return t.enEvaluacion;
  if (turno === 'jefatura') return t.esperandoValidacion;
  return '';
}

/** Con quién está el trámite y desde cuándo, contando desde su último hecho. */
function conQuien(estado: EstadoMaqueta, recibo: Recibo, t: typeof es, lang: Lang) {
  const manos = enManosDe(recibo, estado);
  return manos ? t.con(nombre(manos.personaId), dia(manos.desde, lang)) : '';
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
  const lang = useLang();
  const t = COPY[lang];
  const eq = (equipo: string) => etiqueta('equipo', equipo, lang);
  return <>
    <Titulo>{t.titulo}</Titulo>
    <section className="m2-seccion" aria-labelledby="m2-programa">
      <h2 id="m2-programa">{t.programa(programa)}</h2>
      <button type="button" className="mobile-action" onClick={() => abrir('solicitar')}>{t.solicitar}</button>
    </section>

    <section className="m2-seccion" aria-labelledby="m2-pendientes-eval">
      <h2 id="m2-pendientes-eval">{t.enCursoTitulo}</h2>
      {enCurso.length ? <ul className="v-filas">{enCurso.map(r => <li key={r.id} className="v-fila m2-evaluacion">
        <FilaEstado marca="pendiente" texto={`${r.programa} · ${eq(r.equipo)}`} nota={`${conQuien(estado, r, t, lang)} · ${estadoPedido(estado, r, t)}`}
          alTocar={() => abrir('certificado:' + r.id)} />
        {r.devoluciones?.length && siguienteRol(r) === 'instructor' ? <div className="m2-motivo">
          <p><strong>{t.motivo}</strong> {r.devoluciones.at(-1)!.comentario}</p>
          <p className="m2-nota">{t.corrige}</p>
        </div> : null}
        {estado.solicitudes.some(s => s.recibo.id === r.id && s.decision?.estado === 'aceptada') && siguienteRol(r) === 'instructor' && <AvanceEtapas estado={estado} recibo={r} />}
      </li>)}</ul> : <p className="v-vacio">{t.sinEnCurso}</p>}
    </section>

    {sinCertificar.length > 0 && <section className="m2-seccion" aria-labelledby="m2-sin-certificar">
      <h2 id="m2-sin-certificar">{t.sinCertificar}</h2>
      <ul className="v-filas">{sinCertificar.map(({ recibo: r, motivo }) => <li className="v-fila" key={r.id}>
        <FilaEstado marca="neutra" texto={`${r.programa} · ${eq(r.equipo)}`} nota={t.motivoDeNuevo(mensaje(motivo, lang))} />
      </li>)}</ul>
    </section>}

    {brechas.length > 0 && <section className="m2-seccion" aria-labelledby="m2-brechas">
      <div className="m2-con-ayuda"><h2 id="m2-brechas">{t.brechas}</h2><Ayuda clave="brecha" /></div>
      <ul className="v-filas">{brechas.map(([id, b]) => <li className="v-fila" key={id}>
        <FilaEstado marca={b.cerrada ? 'ok' : 'alerta'} texto={mensaje(b.texto, lang)} nota={b.cerrada ? t.cerradaB : t.abiertaB} />
      </li>)}</ul>
    </section>}

    <section className="m2-seccion" aria-labelledby="m2-documentos" id="documentos">
      <h2 id="m2-documentos">{t.documentos}</h2>
      <ul className="v-filas">{documentos.map(m => {
        const leido = estado.lecturas[m.id]?.includes(personaId);
        return <li className="v-fila" key={m.id}><FilaEstado marca={leido ? 'ok' : 'pendiente'} estado={leido ? t.leido : t.sinLeer} texto={mensaje(m.titulo, lang)}
          alTocar={() => abrir('documento:' + m.id)} /></li>;
      })}</ul>
    </section>

    <section className="m2-seccion" aria-labelledby="m2-anteriores">
      <h2 id="m2-anteriores">{t.anteriores}</h2>
      {anteriores.length ? <ul className="v-filas">{anteriores.map(r => <li className="v-fila" key={r.id}>
        <FilaEstado marca="ok" texto={`${r.programa} · ${eq(r.equipo)}`}
          nota={estado.calidad[r.id]?.estado === 'anulada' ? t.anuladaEl(dia(estado.calidad[r.id].fecha ?? r.pasos[2].fecha!, lang), mensaje(estado.calidad[r.id].motivo ?? '', lang))
            : t.aprobada(dia(r.pasos[2].fecha!, lang))}
          alTocar={() => abrir('certificado:' + r.id)} />
      </li>)}</ul> : <p className="v-vacio">{t.sinAnteriores}</p>}
    </section>
    <Accesos titulo={t.conInstructor} ids={['mensajes', 'necesidades']} />
  </>;
}
