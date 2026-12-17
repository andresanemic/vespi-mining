// Rutas de la maqueta: qué secciones existen para cada rol y a cuál lleva un destino. Los pendientes, el
// próximo paso y las señales y la Guía pasan por aquí, para que ningún destino abra una sección
// que el rol no tiene.
import type { ViewRole } from './roles-vista';

export const SECCIONES: Record<ViewRole, readonly string[]> = {
  operador: ['inicio', 'instruccion', 'autorizaciones', 'perfil', 'mensajes', 'necesidades', 'anuncios'],
  instructor: ['inicio', 'alumnos', 'documentos', 'perfil', 'mensajes', 'observaciones', 'necesidades', 'anuncios'],
  contratista: ['inicio', 'dotacion'],
  mandante: ['inicio', 'pagos'],
  jefatura: ['inicio', 'validar', 'equipo', 'perfil', 'necesidades', 'anuncios'],
};

const porTipo: Record<string, string> = {
  documento: 'instruccion', renovar: 'autorizaciones', certificado: 'autorizaciones', necesidad: 'necesidades', anuncio: 'anuncios',
};

/** Lo que se abre encima de cualquier sección de un rol: la Guía y Beneficios. */
export const HOJAS_DE_TODOS = ['guia', 'beneficios'] as const;

/** La sección a la que lleva un destino: `tipo:id` (un documento, una renovación…) o el nombre de una sección. */
export function seccionDe(destino: string): string {
  const tipo = destino.split(':')[0];
  return porTipo[tipo] ?? tipo;
}

export type Ruta = { rol: ViewRole; seccion: string; detalle?: string };

export function rutaValida(ruta: Ruta): boolean {
  return SECCIONES[ruta.rol].includes(ruta.seccion);
}
