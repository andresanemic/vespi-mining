// El camino: la ruta Inicia, Puedo, Más y Avanza como lugar de la persona. No calcula nada nuevo: lee el
// mismo dato que habilidades() y lo dice como lugar en la ruta, nunca como «hándicap».
// «Qué falta para la siguiente»: 
// (STAGES y nextTxt). Prompt del autor: fuente/046-habit-garden.txt. No se portan las plantas ni la racha.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, programasV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { operadoresDe, pendientes, vigencia } from './indicadores.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { habilidades, handicap } from './indice.ts';
import type { Persona } from '../three-step';
import type { EstadoMaqueta } from './tipos';

// @ts-expect-error Node runs the lab tests directly from TypeScript.
export { porCelebrar } from './estado.ts';

export const ESTACIONES = ['inicia', 'puedo', 'mas', 'avanza'] as const;
export type EstacionId = typeof ESTACIONES[number];
// El sentido que Francisco da a cada programa en sus documentos. Son tipos de instrucción; la app los muestra
// como ruta, y una estación se marca alcanzada solo con un certificado propio de ese programa.
export const SENTIDOS = ['operadores nuevos', 'reinstrucciones', 'suma equipos', 'suma nuevas tecnologías'] as const;
export type Estacion = {
  id: EstacionId; nombre: string; sentido: string;
  estado: 'alcanzada' | 'actual' | 'siguiente' | 'futura' | 'sin-certificado';
  certificadoId?: string; falta?: string;
};

export function estaciones(personaId: string, estado: EstadoMaqueta): Estacion[] {
  const { desbloqueadas, bloqueadas } = habilidades(personaId, estado);
  const nivel = handicap(personaId, estado).nivel ?? 0;
  return ESTACIONES.map((id, i) => {
    const nombre: string = programasV2[i];
    const medalla = desbloqueadas.filter((m: { programa: string }) => m.programa === nombre)
      .sort((a: { fecha: string }, b: { fecha: string }) => b.fecha.localeCompare(a.fecha))[0];
    const sentido = SENTIDOS[i];
    if (i < nivel && medalla) return { id, nombre, sentido, estado: i === nivel - 1 ? 'actual' : 'alcanzada', certificadoId: medalla.reciboId };
    if (i < nivel) return { id, nombre, sentido, estado: 'sin-certificado', falta: `No tienes un certificado de ${nombre}.` };
    if (i > nivel) return { id, nombre, sentido, estado: 'futura', falta: `Todavía no tienes un certificado de ${nombre}.` };
    const equipo = bloqueadas.find((b: { programa: string }) => b.programa === nombre)?.equipo;
    return { id, nombre, sentido, estado: 'siguiente', falta: `Te falta aprobar la evaluación de ${nombre}${equipo ? ' en ' + equipo : ''}.` };
  });
}

export function lugar(personaId: string, estado: EstadoMaqueta) {
  const nivel = handicap(personaId, estado).nivel ?? 0;
  // Cuentan las etapas con certificado propio, no el nivel: quien solo tiene Avanza lleva una de cuatro.
  const propias = estaciones(personaId, estado).filter(e => e.certificadoId).length;
  return { texto: nivel ? `Vas en ${programasV2[nivel - 1]}` : `Empiezas en ${programasV2[0]}`, etapas: `${propias} de 4 programas` };
}

// ── La segunda vista, «por tipo» ──
// Francisco define cada programa por cuándo se usa y no dice que sean una escalera. Aquí los cuatro son tipos de
// instrucción: de cada uno se dice solo si la persona tiene un certificado propio. No hay «siguiente», «futura» ni «va en».
export type ProgramaTipo = { id: EstacionId; nombre: string; sentido: string; certificadoId?: string };

export function programasDe(personaId: string, estado: EstadoMaqueta): ProgramaTipo[] {
  return estaciones(personaId, estado).map(({ id, nombre, sentido, certificadoId }) => ({ id, nombre, sentido, ...(certificadoId ? { certificadoId } : {}) }));
}

const enLista = (nombres: string[]) => nombres.length > 1 ? nombres.slice(0, -1).join(', ') + ' y ' + nombres.at(-1) : nombres[0] ?? '';

/** Cuántos programas tiene la persona y cuáles, sin decir dónde «va». */
export function lugarPorTipo(personaId: string, estado: EstadoMaqueta): { texto: string; lista: string } {
  const propios = programasDe(personaId, estado).filter(p => p.certificadoId).map(p => p.nombre);
  if (!propios.length) return { texto: 'Aún sin programas', lista: 'Aún sin programas' };
  return { texto: `Tienes ${propios.length} de 4 programas`, lista: enLista(propios) };
}

/** Las personas del área en cada programa que tienen: una persona con dos programas aparece en los dos. Por grupo y nombre. */
export function personasPorPrograma(estado: EstadoMaqueta, area: Persona['area']) {
  const lista: Record<EstacionId, { id: string; nombre: string; grupo: number }[]> = { inicia: [], puedo: [], mas: [], avanza: [] };
  for (const persona of operadoresDe(area) as Persona[]) {
    for (const programa of programasDe(persona.id, estado)) if (programa.certificadoId) lista[programa.id].push({ id: persona.id, nombre: persona.nombre, grupo: persona.grupo });
  }
  for (const personas of Object.values(lista)) personas.sort((a, b) => a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es'));
  return lista;
}

/** Lo que se dice de otra persona, para el instructor y la jefatura: los programas que tiene certificados. No se dice
 * dónde «va»: quien solo tiene Avanza no va en ningún lugar de una escalera.
 * Es la misma frase en las dos vistas y el único nombre para quien aún no tiene certificados. */
export function lugarDe(personaId: string, estado: EstadoMaqueta): string {
  return lugarPorTipo(personaId, estado).lista;
}

/** Cuántas personas de `ids` hay en cada programa y cuántas aún no tienen ninguno. En ruta, cada persona cuenta en
 * su programa más alto, así que la suma más `sinPrograma` da el total; por tipo, en cada programa que tiene. */
export function conteoPorPrograma(ids: string[], estado: EstadoMaqueta, vista: 'ruta' | 'tipo'): { porPrograma: number[]; sinPrograma: number } {
  const porPrograma = [0, 0, 0, 0];
  let sinPrograma = 0;
  for (const id of ids) {
    const propios = programasDe(id, estado).map((p, i) => p.certificadoId ? i : -1).filter(i => i >= 0);
    if (!propios.length) { sinPrograma++; continue; }
    for (const i of vista === 'tipo' ? propios : [Math.max(...propios)]) porPrograma[i]++;
  }
  return { porPrograma, sinPrograma };
}

// El turno se lee del recibo vigente: la copia que guarda la solicitud no se actualiza al certificar ni al validar.
const enCurso = (personaId: string, estado: EstadoMaqueta) => estado.solicitudes.some(s => {
  const recibo = estado.recibos.find(r => r.id === s.recibo.id) ?? s.recibo;
  return recibo.alumnoId === personaId && s.decision?.estado === 'aceptada' && !recibo.pasos[2].fecha &&
    !estado.cierres.some(c => c.reciboId === recibo.id);
});

export function proximoPaso(personaId: string, estado: EstadoMaqueta): { frase: string; accion?: { etiqueta: string; destino: string } } {
  const filas: { clave: string; texto: string; destino: string }[] = pendientes(estado, 'operador', personaId);
  // De varias renovaciones, la que vence antes; el orden en que están guardadas no decide.
  const venceDe = (reciboId: string) => estado.pases.find(p => p.reciboId === reciboId)?.vence ?? '';
  const renovar = filas.filter(f => f.destino.startsWith('renovar:')).sort((a, b) => venceDe(a.clave).localeCompare(venceDe(b.clave)))[0];
  if (renovar) {
    const pase = estado.pases.find(p => p.reciboId === renovar.clave);
    const equipo = estado.recibos.find(r => r.id === renovar.clave)?.equipo ?? 'tu equipo';
    const { estado: vigente, dias } = vigencia(pase?.vence ?? FECHA_MAQUETA, FECHA_MAQUETA);
    return {
      frase: vigente === 'vencido' ? `Tu autorización de ${equipo} venció. Solicita la renovación.`
        : `Tu autorización de ${equipo} vence en ${dias} ${dias === 1 ? 'día' : 'días'}. Renuévala con tiempo.`,
      accion: { etiqueta: 'Renovar', destino: renovar.destino },
    };
  }
  const documento = filas.find(f => f.destino.startsWith('documento:'));
  if (documento) return { frase: `Tienes un documento por leer: ${documento.texto}.`, accion: { etiqueta: 'Leer documento', destino: documento.destino } };
  if (filas[0]) return { frase: filas[0].texto + '.', accion: { etiqueta: 'Ver', destino: filas[0].destino } };
  const siguiente = estaciones(personaId, estado).find(e => e.estado === 'siguiente');
  if (enCurso(personaId, estado)) return { frase: `Tu evaluación está en curso. Tu instructor registra cada etapa.` };
  if (siguiente) return { frase: `Estás al día. Tu próximo paso es la evaluación de ${siguiente.nombre}.`, accion: { etiqueta: 'Solicitar evaluación', destino: 'solicitar' } };
  return { frase: 'Estás al día. Nada pendiente por hoy.' };
}

// La abeja acompaña con cuatro stickers de la marca (public/stickers/): saludo, lupa, pausa y celebración.
export function abeja(personaId: string, estado: EstadoMaqueta, porCelebrar = false): 'saludo' | 'lupa' | 'pausa' | 'celebracion' {
  if (porCelebrar) return 'celebracion';
  if (enCurso(personaId, estado)) return 'lupa';
  return pendientes(estado, 'operador', personaId).length ? 'saludo' : 'pausa';
}

export function porEstacion(estado: EstadoMaqueta, area: Persona['area']) {
  const conteo = { sinEstacion: 0, inicia: 0, puedo: 0, mas: 0, avanza: 0 };
  for (const persona of operadoresDe(area) as Persona[]) {
    const nivel = handicap(persona.id, estado).nivel;
    conteo[nivel ? ESTACIONES[nivel - 1] : 'sinEstacion']++;
  }
  return conteo;
}

/** Las personas del área en cada etapa, con nombre, en orden de grupo y nombre. La jefatura de esa área las ve así. */
export function personasPorEstacion(estado: EstadoMaqueta, area: Persona['area']) {
  const lista: Record<EstacionId | 'sinEstacion', { id: string; nombre: string; grupo: number }[]> = { sinEstacion: [], inicia: [], puedo: [], mas: [], avanza: [] };
  for (const persona of operadoresDe(area) as Persona[]) {
    const nivel = handicap(persona.id, estado).nivel;
    lista[nivel ? ESTACIONES[nivel - 1] : 'sinEstacion'].push({ id: persona.id, nombre: persona.nombre, grupo: persona.grupo });
  }
  for (const personas of Object.values(lista)) personas.sort((a, b) => a.grupo - b.grupo || a.nombre.localeCompare(b.nombre, 'es'));
  return lista;
}
