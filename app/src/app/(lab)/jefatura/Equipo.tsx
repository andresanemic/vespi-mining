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

function FichaEquipo({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { estado, despachar, aMano } = useMaqueta();
  const [evaluar, setEvaluar] = useState(false);
  const persona = buscarPersona(id);
  const evaluaciones = estado.evaluacionesJefatura.filter(e => e.personaId === id);
  if (!persona) return null;
  return <Hoja titulo={evaluar ? 'Evaluación de jefatura' : persona.nombre} ancho="amplio" animar={aMano} onCerrar={onCerrar}>
    {evaluar ? <Formulario accion="Guardar evaluación" campos={[
      { id: 'competencias', etiqueta: 'Competencias', multilinea: true, obligatorio: true, maximo: 400 },
      { id: 'nota', etiqueta: 'Nota', obligatorio: true, maximo: 120 },
    ]} onGuardar={d => { if (despachar({ tipo: 'evaluarPersona', personaId: id, competencias: d.competencias, nota: d.nota })) setEvaluar(false); }} /> : <>
      <p className="m2-nota">{persona.cargo} · Grupo {persona.grupo} · {lugarDe(id, estado)}</p>
      <div className="m2-acciones"><button type="button" className="mobile-action" onClick={() => setEvaluar(true)}>Evaluar</button></div>
      {evaluaciones.length > 0 && <section className="v-bloque" aria-label="Evaluaciones de jefatura">
        <h3>Evaluaciones de jefatura</h3>
        <ul className="m2-cartas">{evaluaciones.map((e, i) => <li key={i}><blockquote>{e.competencias}</blockquote><p className="m2-nota">{e.nota} · {dia(e.fecha)}</p></li>)}</ul>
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
  return <>
    <Titulo>Equipo</Titulo>
    <CifraArea area={area} />
    <MosaicoAreas propia={area} />
    <RequiereAtencion />
    <PersonasPorEtapa area={area} />
    <section className="v-bloque" aria-labelledby="m2-indice-area">
      <div className="m2-con-ayuda"><h2 id="m2-indice-area">Índice de cumplimiento del área</h2><Ayuda clave="indice" /></div>
      {/* Una cifra que manda y, al lado, cómo se reparte la gente en tres tramos. Antes eran cuatro cifras del mismo
          peso, apiladas en el teléfono. */}
      <div className="m2-indice-area" role="group" aria-label="Índice del área">
        <p className="m2-indice-area-cifra"><strong>{promedio ?? '–'}</strong><span>{promedio === null ? 'Sin datos' : 'Promedio sobre 100'}</span></p>
        <dl className="m2-indice-area-tramos">
          {([['80-100', 'De 80 a 100', 'alto'], ['50-79', 'De 50 a 79', 'medio'], ['0-49', 'De 0 a 49', 'bajo']] as const).map(([clave, rotulo, tono]) => {
            const total = tramos['80-100'] + tramos['50-79'] + tramos['0-49'];
            return <div key={clave} data-tono={tono}>
              <dt>{rotulo}</dt>
              <dd><span className="m2-indice-area-barra" aria-hidden="true">{tramos[clave] > 0 && <span style={{ width: `${(tramos[clave] / total) * 100}%` }} />}</span>
                <strong>{tramos[clave]}</strong> <span>{tramos[clave] === 1 ? 'persona' : 'personas'}</span></dd>
            </div>;
          })}
        </dl>
      </div>
    </section>
    <section className="v-bloque" aria-labelledby="m2-instructores">
      <h2 id="m2-instructores">Instructores</h2>
      <ul className="v-filas">{instructores.map(i => {
        const notas = estado.evaluacionesInstructor.filter(x => x.instructorId === i.id);
        const promedioI = promedioInstructor(estado.evaluacionesInstructor, i.id);
        return <li className="v-fila" key={i.id}>
          <FilaEstado marca="neutra" texto={i.nombre}
            nota={`${cuenta(notas.length, 'nota de sus alumnos', 'notas de sus alumnos')}${promedioI !== null ? ' · promedio ' + promedioI.toFixed(1).replace('.', ',') : ''}`}
            alTocar={() => abrir('instructor-evaluaciones:' + i.id)} />
        </li>;
      })}</ul>
    </section>
    <Accesos titulo="Del área" ids={['necesidades', 'beneficios']} />
    {tipo === 'grupo' && <Hoja titulo={`Grupo ${id}`} animar onCerrar={cerrar}>
      <ul className="v-filas">{operadoresDe(area).filter(p => String(p.grupo) === id).map(p => <li className="v-fila" key={p.id}>
        <FilaEstado marca="neutra" texto={p.nombre} nota={lugarDe(p.id, estado)} alTocar={() => abrir('persona:' + p.id)} />
      </li>)}</ul>
    </Hoja>}
    {tipo === 'semana' && <Hoja titulo={`Vencen en la semana del ${dia(id)}`} animar onCerrar={cerrar}>
      {deLaSemana.length ? <ul className="v-filas">{deLaSemana.map(p => <li className="v-fila" key={p.reciboId}>
        <FilaEstado marca="neutra" texto={nombre(p.personaId)} nota={`${estado.recibos.find(r => r.id === p.reciboId)?.equipo ?? ''} · vence el ${dia(p.vence)}`}
          alTocar={() => abrir('persona:' + p.personaId)} />
      </li>)}</ul> : <p className="v-vacio">No hay autorizaciones que venzan esa semana.</p>}
    </Hoja>}
    {observacion && <Hoja titulo={observacion.tipo} animar onCerrar={cerrar}>
      <blockquote className="m2-cita">{observacion.texto}</blockquote>
      <p className="m2-nota">{nombre(observacion.instructorId)} · <span className="m2-junto">{dia(observacion.fecha)}</span></p>
    </Hoja>}
    {tipo === 'persona' && id && (puedeAbrir({ rol: 'jefatura', personaId }, 'persona', id, estado) ? <FichaEquipo key={id} id={id} onCerrar={cerrar} />
      : <Hoja titulo="Sin acceso" animar onCerrar={cerrar}><p>No tienes acceso a este registro.</p></Hoja>)}
    {tipo === 'instructor-evaluaciones' && id && buscarPersona(id)?.area === area && <Hoja titulo={'Notas de los alumnos de ' + nombre(id)} animar onCerrar={cerrar}>
      {anotaciones.length ? <ul className="m2-cartas">{anotaciones.map((a, n) => <li key={n}><blockquote>{a.anotacion}</blockquote>
        <p className="m2-nota">{a.calificacion.toFixed(1).replace('.', ',')} · {nombre(a.operadorId)}</p></li>)}</ul>
        : <p className="v-vacio">Todavía no tiene notas de sus alumnos.</p>}
    </Hoja>}
  </>;
}
