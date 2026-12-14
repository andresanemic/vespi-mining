'use client';

// Alumnos: lista filtrable por área, grupo y programa, con el estado de cada solicitud; «Incorporar
// alumno» abre la base de datos del personal. Lista filtrable: portada de V1/TablaDatos.tsx y
// Directorio.tsx (filtros arriba, filas que abren la ficha).
import { pendientes } from '@/lib/lab/v2/indicadores';
import { alumnosDe } from '@/lib/lab/v2/tramite';
import { UserPlus } from '@phosphor-icons/react';
import { useState } from 'react';
import { siguienteRol } from '@/lib/lab/three-step';
import { areas, gruposV2, personasV2, programasV2 } from '@/lib/lab/v2/datos';
import type { EstadoMaqueta } from '@/lib/lab/v2/tipos';
import Titulo from '../comun/Titulo';
import FilaEstado, { type Marca } from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import { cuenta } from '../formato';
import { lugarDe, lugarPorTipo } from '@/lib/lab/v2/camino';
import { useVistaProgramas } from '../comun/vistaProgramas';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

export function estadoAlumno(estado: EstadoMaqueta, alumnoId: string): { marca: Marca; texto: string; corto?: string; programa?: string } {
  const abiertas = estado.recibos.filter(r => r.alumnoId === alumnoId && siguienteRol(r) && !estado.cierres.some(c => c.reciboId === r.id));
  for (const r of abiertas) {
    const solicitud = estado.solicitudes.find(s => s.recibo.id === r.id);
    if (solicitud?.decision?.estado === 'rechazada') continue;
    if (!solicitud?.decision) return { marca: 'pendiente', texto: `Solicitud por aceptar · ${r.programa}`, corto: 'Solicitud por aceptar', programa: r.programa };
    if (siguienteRol(r) === 'instructor') return { marca: r.devoluciones?.length ? 'alerta' : 'pendiente', texto: r.devoluciones?.length ? `Certificado devuelto · ${r.programa}` : `En evaluación · ${r.programa}`, corto: r.devoluciones?.length ? 'Certificado devuelto' : 'En evaluación', programa: r.programa };
    return { marca: 'pendiente', texto: `Esperando validación · ${r.programa}`, corto: 'Esperando validación', programa: r.programa };
  }
  return { marca: 'ok', texto: 'Sin evaluaciones abiertas' };
}

const es = {
  corto: {} as Record<string, string>, incorporarA: (nombre: string) => 'Incorporar a ' + nombre, incorporarAlumno: 'Incorporar alumno', incorporar: 'Incorporar',
  programa: 'Programa', base: 'Base de datos del personal: ', operador: 'operador', operadores: 'operadores', enCuatro: ' en cuatro áreas.', area: 'Área', todas: 'Todas',
  grupo: 'Grupo', todos: 'Todos', grupoN: (g: number) => `Grupo ${g}`, disponible: 'persona disponible', disponibles: 'personas disponibles',
  nota: (cargo: string, area: string, g: number) => `${cargo} · ${area} · Grupo ${g}`, titulo: 'Alumnos', filtros: 'Filtros', grupoTrabajo: 'Grupo de trabajo',
  conBrecha: (texto: string) => <>Con la brecha «{texto}» abierta. </>, verTodos: 'Ver todos', conEvaluacion: 'Con una evaluación en curso. ',
  soloSolicitudes: 'Mostrando solo las solicitudes por aceptar. ', alumno: 'alumno', alumnos: 'alumnos', seguimiento: 'Seguimiento',
};
const en: typeof es = {
  corto: { 'Solicitud por aceptar': 'Request to accept', 'Certificado devuelto': 'Certificate returned', 'En evaluación': 'Being evaluated', 'Esperando validación': 'Waiting for validation' },
  incorporarA: (nombre: string) => 'Add ' + nombre, incorporarAlumno: 'Add a trainee', incorporar: 'Add',
  programa: 'Program', base: 'Staff database: ', operador: 'operator', operadores: 'operators', enCuatro: ' in four areas.', area: 'Area', todas: 'All',
  grupo: 'Group', todos: 'All', grupoN: (g: number) => `Group ${g}`, disponible: 'person available', disponibles: 'people available',
  nota: (cargo: string, area: string, g: number) => `${cargo} · ${area} · Group ${g}`, titulo: 'Trainees', filtros: 'Filters', grupoTrabajo: 'Work group',
  conBrecha: (texto: string) => <>With the gap “{texto}” open. </>, verTodos: 'See all', conEvaluacion: 'With an evaluation in progress. ',
  soloSolicitudes: 'Showing only the requests to accept. ', alumno: 'trainee', alumnos: 'trainees', seguimiento: 'Follow-up',
};
const COPY: Record<Lang, typeof es> = { es, en };

function Incorporar({ onCerrar }: { onCerrar: () => void }) {
  const { estado, despachar } = useMaqueta();
  const [area, setArea] = useState('');
  const [grupo, setGrupo] = useState('');
  const [elegido, setElegido] = useState<string | null>(null);
  const disponibles = personasV2.filter(p => p.rol === 'operador' && !estado.asignados[p.id] &&
    (!area || p.area === area) && (!grupo || String(p.grupo) === grupo));
  const persona = personasV2.find(p => p.id === elegido);
  const lang = useLang();
  const t = COPY[lang];
  return <Hoja titulo={persona ? t.incorporarA(persona.nombre) : t.incorporarAlumno} animar onCerrar={onCerrar}>
    {persona ? <Formulario accion={t.incorporar} campos={[{ id: 'programa', etiqueta: t.programa, opciones: programasV2, obligatorio: true }]}
      onGuardar={({ programa }) => { if (despachar({ tipo: 'incorporarAlumno', operadorId: persona.id, programa: programa as never })) onCerrar(); }} /> : <>
      <p className="m2-nota">{t.base}{cuenta(personasV2.filter(p => p.rol === 'operador').length, t.operador, t.operadores)}{t.enCuatro}</p>
      <div className="m2-filtros">
        <label className="m2-campo"><span>{t.area}</span><select value={area} onChange={e => setArea(e.target.value)}><option value="">{t.todas}</option>{areas.map(a => <option key={a} value={a}>{etiqueta('area', a, lang)}</option>)}</select></label>
        <label className="m2-campo"><span>{t.grupo}</span><select value={grupo} onChange={e => setGrupo(e.target.value)}><option value="">{t.todos}</option>{gruposV2.map(g => <option key={g} value={g}>{t.grupoN(g)}</option>)}</select></label>
      </div>
      <p role="status" className="m2-nota">{cuenta(disponibles.length, t.disponible, t.disponibles)}</p>
      <ul className="v-filas">{disponibles.map(p => <li className="v-fila" key={p.id}>
        <FilaEstado marca="neutra" texto={p.nombre} nota={t.nota(etiqueta('cargo', p.cargo, lang), etiqueta('area', p.area, lang), p.grupo)} alTocar={() => setElegido(p.id)} />
      </li>)}</ul>
    </>}
  </Hoja>;
}

export default function Alumnos() {
  const { estado, personaId, abrir, detalle } = useMaqueta();
  const [area, setArea] = useState('Transporte');
  const [grupo, setGrupo] = useState('');
  const [programa, setPrograma] = useState('');
  const porTipo = useVistaProgramas() === 'tipo';
  const lang = useLang();
  const t = COPY[lang];
  const soloSolicitudes = detalle === 'solicitudes';
  // Desde el pendiente «Evaluaciones en curso» del Inicio. Se guarda aquí: abrir una ficha cambia `detalle`.
  const [soloEnCurso, setSoloEnCurso] = useState(detalle === 'en-curso');
  if (detalle === 'en-curso' && !soloEnCurso) setSoloEnCurso(true);
  const enCurso = new Set<string>(pendientes(estado, 'instructor', personaId).find((f: { clave: string }) => f.clave === 'evaluaciones')?.quienes ?? []);
  // El filtro por brecha se guarda aquí: abrir una ficha cambia `detalle` y no debe deshacerlo.
  const [claveBrecha, setClaveBrecha] = useState<string | null>(detalle?.startsWith('brecha:') ? detalle.slice(7) : null);
  if (detalle?.startsWith('brecha:') && detalle.slice(7) !== claveBrecha) setClaveBrecha(detalle.slice(7));
  const conBrecha = (id: string) => estado.recibos.find(r => r.alumnoId === id && estado.brechas[r.id]?.clave === claveBrecha && !estado.brechas[r.id].cerrada && !estado.cierres.some(c => c.reciboId === r.id));
  const textoBrecha = claveBrecha ? Object.values(estado.brechas).find(b => b.clave === claveBrecha)?.texto : null;
  const alumnos = (alumnosDe(personaId, estado) as typeof personasV2).filter(p => (!area || p.area === area) && (!grupo || String(p.grupo) === grupo) &&
    (!programa || estado.asignados[p.id].programa === programa) &&
    (!soloSolicitudes || estadoAlumno(estado, p.id).texto.startsWith('Solicitud')) && (!claveBrecha || conBrecha(p.id)) && (!soloEnCurso || enCurso.has(p.id)));
  return <>
    <Titulo>{t.titulo}</Titulo>
    <button type="button" className="m2-secundario" onClick={() => abrir('incorporar')}><UserPlus size={20} aria-hidden="true" />{t.incorporarAlumno}</button>
    <div className="m2-filtros" role="group" aria-label={t.filtros}>
      <label className="m2-campo"><span>{t.area}</span><select value={area} onChange={e => setArea(e.target.value)}><option value="">{t.todas}</option>{areas.map(a => <option key={a} value={a}>{etiqueta('area', a, lang)}</option>)}</select></label>
      <label className="m2-campo"><span>{t.grupoTrabajo}</span><select value={grupo} onChange={e => setGrupo(e.target.value)}><option value="">{t.todos}</option>{gruposV2.map(g => <option key={g} value={g}>{t.grupoN(g)}</option>)}</select></label>
      <label className="m2-campo"><span>{t.programa}</span><select value={programa} onChange={e => setPrograma(e.target.value)}><option value="">{t.todos}</option>{programasV2.map(p => <option key={p}>{p}</option>)}</select></label>
    </div>
    {claveBrecha && <p className="m2-nota">{t.conBrecha(mensaje(textoBrecha ?? claveBrecha, lang))}<button type="button" className="m2-texto" onClick={() => { setClaveBrecha(null); abrir(null); }}>{t.verTodos}</button></p>}
    {soloEnCurso && <p className="m2-nota">{t.conEvaluacion}<button type="button" className="m2-texto" onClick={() => { setSoloEnCurso(false); abrir(null); }}>{t.verTodos}</button></p>}
    {soloSolicitudes && <p className="m2-nota">{t.soloSolicitudes}<button type="button" className="m2-texto" onClick={() => abrir(null)}>{t.verTodos}</button></p>}
    <p role="status" className="m2-nota">{cuenta(alumnos.length, t.alumno, t.alumnos)}</p>
    <ul className="v-filas">{[...alumnos].sort((a, b) => Number(!estadoAlumno(estado, a.id).corto) - Number(!estadoAlumno(estado, b.id).corto) || a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es')).map(p => {
      // La píldora aparece solo en quien tiene una evaluación abierta: es lo que distingue su fila.
      const { marca, corto } = estadoAlumno(estado, p.id);
      return <li className="v-fila" key={p.id}><FilaEstado marca={marca} estado={corto && (t.corto[corto] ?? corto)} texto={p.nombre}
        nota={`${mensaje(porTipo ? lugarPorTipo(p.id, estado).lista : lugarDe(p.id, estado), lang)} · ${t.grupoN(p.grupo)}`} alTocar={() => abrir('alumno:' + p.id)} /></li>;
    })}</ul>
    <Accesos titulo={t.seguimiento} ids={['mensajes', 'observaciones', 'necesidades']} />
    {detalle === 'incorporar' && <Incorporar onCerrar={() => abrir(null)} />}
  </>;
}
