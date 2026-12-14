'use client';

// Equipo: el panel del área. La cifra protagonista, las cuatro áreas como mosaico, lo
// que requiere atención, las personas por etapa con nombre, el índice por tramos, los instructores con su promedio
// y la ficha de cada persona con su evaluación de jefatura. Las piezas del panel viven en comun/PanelEquipo.tsx.
import { puedeAbrir } from '@/lib/lab/v2/permisos';
import { useState } from 'react';
import { personasV2 } from '@/lib/lab/v2/datos';
import { operadoresDe, pasesActuales, promedioInstructor } from '@/lib/lab/v2/indicadores';
import { lugarDe } from '@/lib/lab/v2/camino';
import { tramosArea } from '@/lib/lab/v2/indice';
import { CifraArea, MosaicoAreas, PersonasPorEtapa, RequiereAtencion } from '../comun/PanelEquipo';
import Ayuda from '../comun/Ayuda';
import Titulo from '../comun/Titulo';
import FichaPersona from '../FichaPersona';
import FilaEstado from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import Reconocimientos from '../Reconocimientos';
import { cuenta, dia, nombre, persona as buscarPersona } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

const es = {
  evaluacionJefatura: 'Evaluación de jefatura', guardar: 'Guardar evaluación', competencias: 'Competencias', nota: 'Nota',
  linea: (cargo: string, grupo: number, lugar: string) => `${cargo} · Grupo ${grupo} · ${lugar}`, evaluar: 'Evaluar', evaluaciones: 'Evaluaciones de jefatura',
  equipo: 'Equipo', indiceArea: 'Índice de cumplimiento del área', indiceDel: 'Índice del área', sinDatos: 'Sin datos', promedio: 'Promedio sobre 100',
  tramos: { '80-100': 'De 80 a 100', '50-79': 'De 50 a 79', '0-49': 'De 0 a 49' } as Record<'80-100' | '50-79' | '0-49', string>, persona: 'persona', personas: 'personas',
  instructores: 'Instructores', notaAlumnos: 'nota de sus alumnos', notasAlumnos: 'notas de sus alumnos', promedioDe: (n: string) => ' · promedio ' + n,
  decimal: (n: number) => n.toFixed(1).replace('.', ','), delArea: 'Del área', grupo: (id: string) => `Grupo ${id}`,
  semana: (fecha: string) => `Vencen en la semana del ${fecha}`, vence: (equipo: string, fecha: string) => `${equipo} · vence el ${fecha}`,
  sinSemana: 'No hay autorizaciones que venzan esa semana.', sinAcceso: 'Sin acceso', sinAccesoTexto: 'No tienes acceso a este registro.',
  notasDe: (quien: string) => 'Notas de los alumnos de ' + quien, sinNotas: 'Todavía no tiene notas de sus alumnos.',
};
const en: typeof es = {
  evaluacionJefatura: 'Supervisor’s evaluation', guardar: 'Save evaluation', competencias: 'Competencies', nota: 'Rating',
  linea: (cargo: string, grupo: number, lugar: string) => `${cargo} · Group ${grupo} · ${lugar}`, evaluar: 'Evaluate', evaluaciones: 'Supervisor’s evaluations',
  equipo: 'Team', indiceArea: 'Compliance index of the area', indiceDel: 'Area index', sinDatos: 'No data', promedio: 'Average out of 100',
  tramos: { '80-100': 'From 80 to 100', '50-79': 'From 50 to 79', '0-49': 'From 0 to 49' }, persona: 'person', personas: 'people',
  instructores: 'Instructors', notaAlumnos: 'rating from their trainees', notasAlumnos: 'ratings from their trainees', promedioDe: (n: string) => ' · average ' + n,
  decimal: (n: number) => n.toFixed(1), delArea: 'From the area', grupo: (id: string) => `Group ${id}`,
  semana: (fecha: string) => `Expiring in the week of ${fecha}`, vence: (equipo: string, fecha: string) => `${equipo} · expires on ${fecha}`,
  sinSemana: 'No authorizations expire that week.', sinAcceso: 'No access', sinAccesoTexto: 'You do not have access to this record.',
  notasDe: (quien: string) => 'Ratings from ' + quien + '’s trainees', sinNotas: 'No ratings from their trainees yet.',
};
const COPY: Record<Lang, typeof es> = { es, en };

function FichaEquipo({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { estado, despachar, aMano } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const [evaluar, setEvaluar] = useState(false);
  const persona = buscarPersona(id);
  const evaluaciones = estado.evaluacionesJefatura.filter(e => e.personaId === id);
  if (!persona) return null;
  return <Hoja titulo={evaluar ? t.evaluacionJefatura : persona.nombre} ancho="amplio" animar={aMano} onCerrar={onCerrar}>
    {evaluar ? <Formulario accion={t.guardar} campos={[
      { id: 'competencias', etiqueta: t.competencias, multilinea: true, obligatorio: true, maximo: 400 },
      { id: 'nota', etiqueta: t.nota, obligatorio: true, maximo: 120 },
    ]} onGuardar={d => { if (despachar({ tipo: 'evaluarPersona', personaId: id, competencias: d.competencias, nota: d.nota })) setEvaluar(false); }} /> : <>
      <p className="m2-nota">{t.linea(etiqueta('cargo', persona.cargo, lang), persona.grupo, mensaje(lugarDe(id, estado), lang))}</p>
      <div className="m2-acciones"><button type="button" className="mobile-action" onClick={() => setEvaluar(true)}>{t.evaluar}</button></div>
      {evaluaciones.length > 0 && <section className="v-bloque" aria-label={t.evaluaciones}>
        <h3>{t.evaluaciones}</h3>
        <ul className="m2-cartas">{evaluaciones.map((e, i) => <li key={i}><blockquote>{e.competencias}</blockquote><p className="m2-nota">{e.nota} · {dia(e.fecha, lang)}</p></li>)}</ul>
      </section>}
      <Reconocimientos personaId={id} />
      <FichaPersona personaId={id} />
    </>}
  </Hoja>;
}

export default function Equipo() {
  const { estado, personaId, detalle, abrir } = useMaqueta();
  const area = buscarPersona(personaId)?.area ?? 'Transporte';
  const { promedio, tramos } = tramosArea(estado, area);
  const instructores = personasV2.filter(p => p.rol === 'instructor' && p.area === area);
  const [tipo, id] = detalle?.includes(':') ? [detalle.slice(0, detalle.indexOf(':')), detalle.slice(detalle.indexOf(':') + 1)] : [detalle ?? '', ''];
  const cerrar = () => abrir(null);
  const observacion = tipo === 'observacion' ? estado.observaciones.find(o => o.id === id) : undefined;
  const deLaSemana = tipo === 'semana' ? pasesActuales(estado).filter(p => buscarPersona(p.personaId)?.area === area &&
    p.vence >= id && Date.parse(p.vence) < Date.parse(id) + 7 * 86_400_000).sort((a, b) => a.vence.localeCompare(b.vence)) : [];
  const anotaciones = tipo === 'instructor-evaluaciones' ? estado.evaluacionesInstructor.filter(x => x.instructorId === id) : [];
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <Titulo>{t.equipo}</Titulo>
    <CifraArea area={area} />
    <MosaicoAreas propia={area} />
    <RequiereAtencion />
    <PersonasPorEtapa area={area} />
    <section className="v-bloque" aria-labelledby="m2-indice-area">
      <div className="m2-con-ayuda"><h2 id="m2-indice-area">{t.indiceArea}</h2><Ayuda clave="indice" /></div>
      {/* Una cifra que manda y, al lado, cómo se reparte la gente en tres tramos. Antes eran cuatro cifras del mismo
          peso, apiladas en el teléfono. */}
      <div className="m2-indice-area" role="group" aria-label={t.indiceDel}>
        <p className="m2-indice-area-cifra"><strong>{promedio ?? '–'}</strong><span>{promedio === null ? t.sinDatos : t.promedio}</span></p>
        <dl className="m2-indice-area-tramos">
          {([['80-100', 'alto'], ['50-79', 'medio'], ['0-49', 'bajo']] as const).map(([clave, tono]) => {
            const rotulo = t.tramos[clave];
            const total = tramos['80-100'] + tramos['50-79'] + tramos['0-49'];
            return <div key={clave} data-tono={tono}>
              <dt>{rotulo}</dt>
              <dd><span className="m2-indice-area-barra" aria-hidden="true">{tramos[clave] > 0 && <span style={{ width: `${(tramos[clave] / total) * 100}%` }} />}</span>
                <strong>{tramos[clave]}</strong> <span>{tramos[clave] === 1 ? t.persona : t.personas}</span></dd>
            </div>;
          })}
        </dl>
      </div>
    </section>
    <section className="v-bloque" aria-labelledby="m2-instructores">
      <h2 id="m2-instructores">{t.instructores}</h2>
      <ul className="v-filas">{instructores.map(i => {
        const notas = estado.evaluacionesInstructor.filter(x => x.instructorId === i.id);
        const promedioI = promedioInstructor(estado.evaluacionesInstructor, i.id);
        return <li className="v-fila" key={i.id}>
          <FilaEstado marca="neutra" texto={i.nombre}
            nota={`${cuenta(notas.length, t.notaAlumnos, t.notasAlumnos)}${promedioI !== null ? t.promedioDe(t.decimal(promedioI)) : ''}`}
            alTocar={() => abrir('instructor-evaluaciones:' + i.id)} />
        </li>;
      })}</ul>
    </section>
    <Accesos titulo={t.delArea} ids={['necesidades', 'beneficios']} />
    {tipo === 'grupo' && <Hoja titulo={t.grupo(id)} animar onCerrar={cerrar}>
      <ul className="v-filas">{operadoresDe(area).filter(p => String(p.grupo) === id).map(p => <li className="v-fila" key={p.id}>
        <FilaEstado marca="neutra" texto={p.nombre} nota={mensaje(lugarDe(p.id, estado), lang)} alTocar={() => abrir('persona:' + p.id)} />
      </li>)}</ul>
    </Hoja>}
    {tipo === 'semana' && <Hoja titulo={t.semana(dia(id, lang))} animar onCerrar={cerrar}>
      {deLaSemana.length ? <ul className="v-filas">{deLaSemana.map(p => <li className="v-fila" key={p.reciboId}>
        <FilaEstado marca="neutra" texto={nombre(p.personaId)} nota={t.vence(etiqueta('equipo', estado.recibos.find(r => r.id === p.reciboId)?.equipo ?? '', lang), dia(p.vence, lang))}
          alTocar={() => abrir('persona:' + p.personaId)} />
      </li>)}</ul> : <p className="v-vacio">{t.sinSemana}</p>}
    </Hoja>}
    {observacion && <Hoja titulo={mensaje(observacion.tipo, lang)} animar onCerrar={cerrar}>
      <blockquote className="m2-cita">{mensaje(observacion.texto, lang)}</blockquote>
      <p className="m2-nota">{nombre(observacion.instructorId)} · <span className="m2-junto">{dia(observacion.fecha, lang)}</span></p>
    </Hoja>}
    {tipo === 'persona' && id && (puedeAbrir({ rol: 'jefatura', personaId }, 'persona', id, estado) ? <FichaEquipo key={id} id={id} onCerrar={cerrar} />
      : <Hoja titulo={t.sinAcceso} animar onCerrar={cerrar}><p>{t.sinAccesoTexto}</p></Hoja>)}
    {tipo === 'instructor-evaluaciones' && id && buscarPersona(id)?.area === area && <Hoja titulo={t.notasDe(nombre(id))} animar onCerrar={cerrar}>
      {anotaciones.length ? <ul className="m2-cartas">{anotaciones.map((a, n) => <li key={n}><blockquote>{mensaje(a.anotacion, lang)}</blockquote>
        <p className="m2-nota">{t.decimal(a.calificacion)} · {nombre(a.operadorId)}</p></li>)}</ul>
        : <p className="v-vacio">{t.sinNotas}</p>}
    </Hoja>}
  </>;
}
