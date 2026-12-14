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

function Incorporar({ onCerrar }: { onCerrar: () => void }) {
  const { estado, despachar } = useMaqueta();
  const [area, setArea] = useState('');
  const [grupo, setGrupo] = useState('');
  const [elegido, setElegido] = useState<string | null>(null);
  const disponibles = personasV2.filter(p => p.rol === 'operador' && !estado.asignados[p.id] &&
    (!area || p.area === area) && (!grupo || String(p.grupo) === grupo));
  const persona = personasV2.find(p => p.id === elegido);
  return <Hoja titulo={persona ? 'Incorporar a ' + persona.nombre : 'Incorporar alumno'} animar onCerrar={onCerrar}>
    {persona ? <Formulario accion="Incorporar" campos={[{ id: 'programa', etiqueta: 'Programa', opciones: programasV2, obligatorio: true }]}
      onGuardar={({ programa }) => { if (despachar({ tipo: 'incorporarAlumno', operadorId: persona.id, programa: programa as never })) onCerrar(); }} /> : <>
      <p className="m2-nota">Base de datos del personal: {cuenta(personasV2.filter(p => p.rol === 'operador').length, 'operador', 'operadores')} en cuatro áreas.</p>
      <div className="m2-filtros">
        <label className="m2-campo"><span>Área</span><select value={area} onChange={e => setArea(e.target.value)}><option value="">Todas</option>{areas.map(a => <option key={a}>{a}</option>)}</select></label>
        <label className="m2-campo"><span>Grupo</span><select value={grupo} onChange={e => setGrupo(e.target.value)}><option value="">Todos</option>{gruposV2.map(g => <option key={g} value={g}>Grupo {g}</option>)}</select></label>
      </div>
      <p role="status" className="m2-nota">{cuenta(disponibles.length, 'persona disponible', 'personas disponibles')}</p>
      <ul className="v-filas">{disponibles.map(p => <li className="v-fila" key={p.id}>
        <FilaEstado marca="neutra" texto={p.nombre} nota={`${p.cargo} · ${p.area} · Grupo ${p.grupo}`} alTocar={() => setElegido(p.id)} />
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
    <Titulo>Alumnos</Titulo>
    <button type="button" className="m2-secundario" onClick={() => abrir('incorporar')}><UserPlus size={20} aria-hidden="true" />Incorporar alumno</button>
    <div className="m2-filtros" role="group" aria-label="Filtros">
      <label className="m2-campo"><span>Área</span><select value={area} onChange={e => setArea(e.target.value)}><option value="">Todas</option>{areas.map(a => <option key={a}>{a}</option>)}</select></label>
      <label className="m2-campo"><span>Grupo de trabajo</span><select value={grupo} onChange={e => setGrupo(e.target.value)}><option value="">Todos</option>{gruposV2.map(g => <option key={g} value={g}>Grupo {g}</option>)}</select></label>
      <label className="m2-campo"><span>Programa</span><select value={programa} onChange={e => setPrograma(e.target.value)}><option value="">Todos</option>{programasV2.map(p => <option key={p}>{p}</option>)}</select></label>
    </div>
    {claveBrecha && <p className="m2-nota">Con la brecha «{textoBrecha ?? claveBrecha}» abierta. <button type="button" className="m2-texto" onClick={() => { setClaveBrecha(null); abrir(null); }}>Ver todos</button></p>}
    {soloEnCurso && <p className="m2-nota">Con una evaluación en curso. <button type="button" className="m2-texto" onClick={() => { setSoloEnCurso(false); abrir(null); }}>Ver todos</button></p>}
    {soloSolicitudes && <p className="m2-nota">Mostrando solo las solicitudes por aceptar. <button type="button" className="m2-texto" onClick={() => abrir(null)}>Ver todos</button></p>}
    <p role="status" className="m2-nota">{cuenta(alumnos.length, 'alumno', 'alumnos')}</p>
    <ul className="v-filas">{[...alumnos].sort((a, b) => Number(!estadoAlumno(estado, a.id).corto) - Number(!estadoAlumno(estado, b.id).corto) || a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es')).map(p => {
      // La píldora aparece solo en quien tiene una evaluación abierta: es lo que distingue su fila.
      const { marca, corto } = estadoAlumno(estado, p.id);
      return <li className="v-fila" key={p.id}><FilaEstado marca={marca} estado={corto} texto={p.nombre}
        nota={`${porTipo ? lugarPorTipo(p.id, estado).lista : lugarDe(p.id, estado)} · Grupo ${p.grupo}`} alTocar={() => abrir('alumno:' + p.id)} /></li>;
    })}</ul>
    <Accesos titulo="Seguimiento" ids={['mensajes', 'observaciones', 'necesidades']} />
    {detalle === 'incorporar' && <Incorporar onCerrar={() => abrir(null)} />}
  </>;
}
