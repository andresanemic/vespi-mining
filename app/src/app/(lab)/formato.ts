// Formato compartido de la maqueta: nombres, fechas y textos de vigencia, escritos igual en toda la app.
import { pasesActuales } from '@/lib/lab/v2/indicadores';
import { FECHA_MAQUETA, personasV2 } from '@/lib/lab/v2/datos';
import { vigencia } from '@/lib/lab/v2/indicadores';
import type { Persona, Recibo, Rol } from '@/lib/lab/three-step';
import type { Destino, EstadoMaqueta } from '@/lib/lab/v2/tipos';

export const persona = (id: string): Persona | undefined => personasV2.find(p => p.id === id);
export const nombre = (id: string) => persona(id)?.nombre ?? 'Persona del área';
export const primerNombre = (id: string) => nombre(id).split(' ')[0];
/** Resumen corto de a quiénes toca una fila: nombres de pila, con apellido cuando el nombre se repite en el área. */
export function resumenNombres(ids: string[]): string {
  const corto = (id: string) => {
    const p = persona(id);
    if (!p) return '';
    const pila = p.nombre.split(' ')[0];
    return personasV2.some(o => o.id !== id && o.area === p.area && o.nombre.split(' ')[0] === pila) ? p.nombre : pila;
  };
  const n = [...new Set(ids)].map(corto).filter(Boolean);
  return n.length <= 2 ? n.join(' y ') : `${n[0]}, ${n[1]} y ${n.length - 2} más`;
}

const fechaHora = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23', timeZone: 'America/Santiago' });
const fechaDia = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const fechaLarga = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const conHora = (iso: string) => fechaHora.format(new Date(iso));
// Una fecha no se parte en dos líneas: un «word joiner» (U+2060) a cada lado de sus guiones quita el
// punto de corte sin cambiar el guion que se ve.
export const sinCorte = (fecha: string) => fecha.replaceAll('-', '\u2060-\u2060');
export const dia = (iso: string) => sinCorte(fechaDia.format(new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso)));
export const diaLargo = (iso: string) => fechaLarga.format(new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso));

export const rolCargo: Record<Rol, string> = { operador: 'Operador', instructor: 'Instructor', jefatura: 'Jefatura' };
export const firmaDe: Record<Rol, { hecha: string; falta: string; boton: string }> = {
  operador: { hecha: 'Solicitó la evaluación', falta: 'Solicitar la evaluación', boton: 'Firmar' },
  instructor: { hecha: 'Certificó los resultados', falta: 'Certificar los resultados', boton: 'Certificar' },
  jefatura: { hecha: 'Validó el certificado', falta: 'Validar el certificado', boton: 'Validar' },
};

/** Texto de vigencia de una autorización: «Vigente hasta el 20-11-2027», «Vence en 16 días», «Vencida el …». */
export function textoVigencia(vence: string) {
  const { estado, dias } = vigencia(vence, FECHA_MAQUETA);
  if (estado === 'vencido') return { estado, texto: 'Vencida el ' + dia(vence) };
  if (estado === 'por vencer') return { estado, texto: dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence en ${dias} días` };
  return { estado, texto: 'Vigente hasta el ' + dia(vence) };
}

export const etiquetaEstado = { vigente: 'Vigente', 'por vencer': 'Por vencer', vencido: 'Vencida' } as const;

export function vencimientoDe(estado: EstadoMaqueta, reciboId: string) {
  // Solo las autorizaciones actuales: una anulada o reemplazada ya no tiene vigencia que mostrar.
  return pasesActuales(estado).find((p: { reciboId: string }) => p.reciboId === reciboId)?.vence;
}

export function textoDestino(destino: Destino) {
  if (destino.tipo === 'todos') return 'Todas las áreas';
  if (destino.tipo === 'area') return 'Área ' + destino.area;
  return `Grupo ${destino.grupo} · ${destino.area}`;
}

export function resultadoDe(estado: EstadoMaqueta, recibo: Recibo) {
  const etapas = estado.etapas[recibo.id];
  if (recibo.pasos[1].fecha) return 'Aprobado en la etapa teórica y en la práctica';
  if (!etapas) return 'Evaluación sin iniciar';
  return `Teórica: paso ${etapas.teorica} de 5 · Práctica: paso ${etapas.practica} de 5`;
}

/** Frase exacta que se firma en cada paso (Connect D2: la consecuencia, no el formulario). */
export function fraseFirma(recibo: Recibo, rol: Rol) {
  const alumno = nombre(recibo.alumnoId);
  if (rol === 'operador') return `Solicito la evaluación ${recibo.programa} en ${recibo.equipo}.`;
  if (rol === 'instructor') return `Certifico que ${alumno} aprobó la evaluación práctica de ${recibo.equipo}, programa ${recibo.programa}.`;
  return `Valido el certificado de ${alumno} para operar ${recibo.equipo}, programa ${recibo.programa}.`;
}

/** «1 desvío abierto», «2 desvíos abiertos». */
export const cuenta = (n: number, singular: string, plural: string) => `${n} ${n === 1 ? singular : plural}`;
