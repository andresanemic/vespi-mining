// Formato compartido de la maqueta: nombres, fechas y textos de vigencia, escritos igual en toda la app.
import { pasesActuales } from '@/lib/lab/v2/indicadores';
import { FECHA_MAQUETA, personasV2 } from '@/lib/lab/v2/datos';
import { vigencia } from '@/lib/lab/v2/indicadores';
import type { Persona, Recibo, Rol } from '@/lib/lab/three-step';
import type { Destino, EstadoMaqueta } from '@/lib/lab/v2/tipos';
import type { Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';

export const persona = (id: string): Persona | undefined => personasV2.find(p => p.id === id);
export const nombre = (id: string, lang: Lang = 'es') => persona(id)?.nombre ?? (lang === 'es' ? 'Persona del área' : 'Person in the area');
export const primerNombre = (id: string) => nombre(id).split(' ')[0];
/** Resumen corto de a quiénes toca una fila: nombres de pila, con apellido cuando el nombre se repite en el área. */
export function resumenNombres(ids: string[], lang: Lang = 'es'): string {
  const corto = (id: string) => {
    const p = persona(id);
    if (!p) return '';
    const pila = p.nombre.split(' ')[0];
    return personasV2.some(o => o.id !== id && o.area === p.area && o.nombre.split(' ')[0] === pila) ? p.nombre : pila;
  };
  const n = [...new Set(ids)].map(corto).filter(Boolean);
  if (lang === 'en') return n.length <= 2 ? n.join(' and ') : `${n[0]}, ${n[1]} and ${n.length - 2} more`;
  return n.length <= 2 ? n.join(' y ') : `${n[0]}, ${n[1]} y ${n.length - 2} más`;
}

const fechaHora = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/Santiago' });
const fechaDia = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const fechaLarga = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const conHora = (iso: string, lang: Lang = 'es') => lang === 'es' ? fechaHora.format(new Date(iso)) : formatoFecha(iso, lang, 'hora');
// Una fecha no se parte en dos líneas: un «word joiner» (U+2060) a cada lado de sus guiones quita el
// punto de corte sin cambiar el guion que se ve.
export const sinCorte = (fecha: string) => fecha.replaceAll('-', '\u2060-\u2060');
export const dia = (iso: string, lang: Lang = 'es') => lang === 'es' ? sinCorte(fechaDia.format(new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso))) : formatoFecha(iso, lang);
export const diaLargo = (iso: string, lang: Lang = 'es') => lang === 'es' ? fechaLarga.format(new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso)) : formatoFecha(iso, lang, 'larga');

/** A date in the language of the screen, with the month in letters so it never reads two ways. The Spanish forms
 * above stay as they were. `corta` is the day with the abbreviated month; `larga` spells the month; `hora` adds the time. */
export function formatoFecha(fecha: string, lang: Lang, forma: 'corta' | 'larga' | 'hora' = 'corta'): string {
  // Layer (f) of the bilingual task writes the month in letters; until then the day goes in ISO form.
  return `${new Date(fecha.length === 10 ? fecha + 'T12:00:00Z' : fecha).toISOString().slice(0, forma === 'hora' ? 16 : 10)}${lang === 'en' ? '' : ''}`;
}

export const rolCargo: Record<Rol, string> = { operador: 'Operador', instructor: 'Instructor', jefatura: 'Jefatura' };
export const firmaDe: Record<Rol, { hecha: string; falta: string; boton: string }> = {
  operador: { hecha: 'Solicitó la evaluación', falta: 'Solicitar la evaluación', boton: 'Firmar' },
  instructor: { hecha: 'Certificó los resultados', falta: 'Certificar los resultados', boton: 'Certificar' },
  jefatura: { hecha: 'Validó el certificado', falta: 'Validar el certificado', boton: 'Validar' },
};
export const ROL_CARGO: Record<Lang, Record<Rol, string>> = {
  es: rolCargo,
  en: { operador: 'Operator', instructor: 'Instructor', jefatura: 'Supervisor' },
};
export const FIRMA_DE: Record<Lang, typeof firmaDe> = {
  es: firmaDe,
  en: {
    operador: { hecha: 'Requested the evaluation', falta: 'Request the evaluation', boton: 'Sign' },
    instructor: { hecha: 'Certified the results', falta: 'Certify the results', boton: 'Certify' },
    jefatura: { hecha: 'Validated the certificate', falta: 'Validate the certificate', boton: 'Validate' },
  },
};

/** Texto de vigencia de una autorización: «Vigente hasta el 20-11-2027», «Vence en 16 días», «Vencida el …». */
export function textoVigencia(vence: string, lang: Lang = 'es') {
  const { estado, dias } = vigencia(vence, FECHA_MAQUETA);
  if (lang === 'en') {
    if (estado === 'vencido') return { estado, texto: 'Expired on ' + dia(vence, lang) };
    if (estado === 'por vencer') return { estado, texto: dias === 0 ? 'Expires today' : dias === 1 ? 'Expires tomorrow' : `Expires in ${dias} days` };
    return { estado, texto: 'Valid until ' + dia(vence, lang) };
  }
  if (estado === 'vencido') return { estado, texto: 'Vencida el ' + dia(vence) };
  if (estado === 'por vencer') return { estado, texto: dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence en ${dias} días` };
  return { estado, texto: 'Vigente hasta el ' + dia(vence) };
}

export const etiquetaEstado = { vigente: 'Vigente', 'por vencer': 'Por vencer', vencido: 'Vencida' } as const;
export const ETIQUETA_ESTADO: Record<Lang, Record<keyof typeof etiquetaEstado, string>> = {
  es: etiquetaEstado,
  en: { vigente: 'Valid', 'por vencer': 'Expiring soon', vencido: 'Expired' },
};

export function vencimientoDe(estado: EstadoMaqueta, reciboId: string) {
  // Solo las autorizaciones actuales: una anulada o reemplazada ya no tiene vigencia que mostrar.
  return pasesActuales(estado).find((p: { reciboId: string }) => p.reciboId === reciboId)?.vence;
}

export function textoDestino(destino: Destino, lang: Lang = 'es') {
  if (lang === 'en') {
    if (destino.tipo === 'todos') return 'All areas';
    if (destino.tipo === 'area') return etiqueta('area', destino.area, lang) + ' area';
    return `Group ${destino.grupo} · ${etiqueta('area', destino.area, lang)}`;
  }
  if (destino.tipo === 'todos') return 'Todas las áreas';
  if (destino.tipo === 'area') return 'Área ' + destino.area;
  return `Grupo ${destino.grupo} · ${destino.area}`;
}

export function resultadoDe(estado: EstadoMaqueta, recibo: Recibo, lang: Lang = 'es') {
  const etapas = estado.etapas[recibo.id];
  if (lang === 'en') {
    if (recibo.pasos[1].fecha) return 'Passed the theory and the practical stages';
    if (!etapas) return 'Evaluation not started';
    return `Theory: step ${etapas.teorica} of 5 · Practical: step ${etapas.practica} of 5`;
  }
  if (recibo.pasos[1].fecha) return 'Aprobado en la etapa teórica y en la práctica';
  if (!etapas) return 'Evaluación sin iniciar';
  return `Teórica: paso ${etapas.teorica} de 5 · Práctica: paso ${etapas.practica} de 5`;
}

/** Frase exacta que se firma en cada paso (Connect D2: la consecuencia, no el formulario). */
export function fraseFirma(recibo: Recibo, rol: Rol, lang: Lang = 'es') {
  const alumno = nombre(recibo.alumnoId);
  if (lang === 'en') {
    const equipo = etiqueta('equipo', recibo.equipo, lang);
    if (rol === 'operador') return `I request the ${recibo.programa} evaluation on ${equipo}.`;
    if (rol === 'instructor') return `I certify that ${alumno} passed the practical evaluation on ${equipo}, ${recibo.programa} program.`;
    return `I validate the certificate of ${alumno} to operate ${equipo}, ${recibo.programa} program.`;
  }
  if (rol === 'operador') return `Solicito la evaluación ${recibo.programa} en ${recibo.equipo}.`;
  if (rol === 'instructor') return `Certifico que ${alumno} aprobó la evaluación práctica de ${recibo.equipo}, programa ${recibo.programa}.`;
  return `Valido el certificado de ${alumno} para operar ${recibo.equipo}, programa ${recibo.programa}.`;
}

/** «1 desvío abierto», «2 desvíos abiertos». */
export const cuenta = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;
