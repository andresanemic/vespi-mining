// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, personasV2, programasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { operadoresDe, pasesActuales, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { paraPersona } from './material.ts';
import type { Persona } from '../three-step';
import type { EstadoMaqueta, Medalla, Programa } from './tipos';

const aporte = (hechos: number, total: number) => total ? 25 * hechos / total : 25;

export function indiceCumplimiento(personaId: string, estado: EstadoMaqueta) {
  const persona = personasV2.find(p => p.id === personaId);
  const propios = pasesActuales(estado).filter(p => p.personaId === personaId);
  const aRenovar = propios.filter(p => vigencia(p.vence, FECHA_MAQUETA).estado !== 'vigente');
  const solicitadas = aRenovar.filter(p => {
    return estado.solicitudes.some(s => s.recibo.alumnoId === personaId &&
      estado.reemplazos[s.recibo.id] === p.reciboId &&
      s.decision?.estado !== 'rechazada' && !estado.cierres.some(c => c.reciboId === s.recibo.id));
  });
  const documentos = persona ? estado.materiales.filter(m => paraPersona(m.destino, persona)) : [];
  const brechas = Object.entries(estado.brechas)
    .filter(([id]) => estado.recibos.some(r => r.id === id && r.alumnoId === personaId))
    .map(([, brecha]) => brecha);
  const componentes = {
    // Sin ninguna autorización este componente vale 0, no 25: la falta de datos no cuenta como cumplimiento.
    autorizaciones: propios.length ? aporte(propios.filter(p => vigencia(p.vence, FECHA_MAQUETA).estado !== 'vencido').length, propios.length) : 0,
    renovaciones: aporte(solicitadas.length, aRenovar.length),
    lecturas: aporte(documentos.filter(d => estado.lecturas[d.id]?.includes(personaId)).length, documentos.length),
    brechas: aporte(brechas.filter(b => b.cerrada).length, brechas.length),
  };
  // Sin autorizaciones ni documentos asignados no hay nada que medir: la persona no tiene índice («Sin datos»).
  const total: number | null = !propios.length && !documentos.length ? null
    : Math.round(Object.values(componentes).reduce((suma, valor) => suma + valor, 0));
  return { total, componentes };
}

export function habilidades(personaId: string, estado: EstadoMaqueta) {
  const porEquipo = new Map<string, Map<Programa, Medalla>>();
  for (const recibo of estado.recibos) {
    const fecha = recibo.pasos[2].fecha;
    // Una certificación anulada no da medalla ni etapa.
    if (recibo.alumnoId !== personaId || !fecha || estado.cierres.some(c => c.reciboId === recibo.id) || estado.calidad[recibo.id]?.estado === 'anulada') continue;
    const medallas = porEquipo.get(recibo.equipo) ?? new Map<Programa, Medalla>();
    const anterior = medallas.get(recibo.programa);
    if (!anterior || anterior.fecha <= fecha) {
      medallas.set(recibo.programa, { personaId, programa: recibo.programa, equipo: recibo.equipo, reciboId: recibo.id, fecha });
    }
    porEquipo.set(recibo.equipo, medallas);
  }
  const desbloqueadas = [...porEquipo.values()].flatMap(medallas => [...medallas.values()]);
  const bloqueadas = [...porEquipo.entries()].flatMap(([equipo, medallas]) => {
    const maximo = Math.max(...[...medallas.keys()].map(programa => programasV2.indexOf(programa)));
    const programa = programasV2[maximo + 1];
    return programa ? [{ programa, equipo, requisito: 'Se obtiene con la evaluación de este programa, validada por la jefatura' }] : [];
  });
  return { desbloqueadas, bloqueadas };
}

export function handicap(personaId: string, estado: EstadoMaqueta) {
  const { desbloqueadas } = habilidades(personaId, estado);
  const niveles = [1, 2, 3, 4] as const;
  const indice = Math.max(-1, ...desbloqueadas.map(m => programasV2.indexOf(m.programa)));
  return { nivel: niveles[indice] ?? null, habilidades: desbloqueadas.length };
}

export function nivelesArea(estado: EstadoMaqueta, area: Persona['area']) {
  const niveles = { sinNivel: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const persona of operadoresDe(area)) niveles[handicap(persona.id, estado).nivel ?? 'sinNivel']++;
  return niveles;
}

export function tramosArea(estado: EstadoMaqueta, area: Persona['area']) {
  const resultados = operadoresDe(area).map((p: Persona) => indiceCumplimiento(p.id, estado).total).filter((valor: number | null): valor is number => valor !== null);
  const tramos = { '0-49': 0, '50-79': 0, '80-100': 0 };
  for (const valor of resultados) tramos[valor < 50 ? '0-49' : valor < 80 ? '50-79' : '80-100']++;
  return { promedio: resultados.length ? Math.round(resultados.reduce((suma, valor) => suma + valor, 0) / resultados.length) : null, tramos };
}

const porGrupoYNombre = (a: { grupo: number; nombre: string }, b: { grupo: number; nombre: string }) => a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es');

/** Las personas del área en cada tramo del índice, con nombre, en orden de grupo y nombre: nunca de mejor a peor. */
export function personasPorTramo(estado: EstadoMaqueta, area: Persona['area']) {
  const tramos: Record<'0-49' | '50-79' | '80-100' | 'sinDatos', { id: string; nombre: string; grupo: number; indice: number | null }[]> =
    { '0-49': [], '50-79': [], '80-100': [], sinDatos: [] };
  for (const p of (operadoresDe(area) as Persona[])) {
    const indice: number | null = indiceCumplimiento(p.id, estado).total;
    tramos[indice === null ? 'sinDatos' : indice < 50 ? '0-49' : indice < 80 ? '50-79' : '80-100'].push({ id: p.id, nombre: p.nombre, grupo: p.grupo, indice });
  }
  for (const lista of Object.values(tramos)) lista.sort(porGrupoYNombre);
  return tramos;
}
