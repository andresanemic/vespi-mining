// The equipment catalog of the circuit and the contracts (1 CAEX serie E, 2 Pala de carguío, 3 Camión de servicios,
// 4 Perforadora: the mock's equipoPorArea) and the four programs (0 Inicia, 1 Puedo, 2 Más, 3 Avanza). A request's
// equipment is free text, as in the mock; it matches the catalog ignoring case, accents and extra spaces.
import type { Equipo, Programa } from './visit';

export const EQUIPOS: Record<Equipo, string> = { 1: 'CAEX serie E', 2: 'Pala de carguío', 3: 'Camión de servicios', 4: 'Perforadora' };
export const PROGRAMAS: Record<Programa, string> = { 0: 'Inicia', 1: 'Puedo', 2: 'Más', 3: 'Avanza' };

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const BY_TEXT = new Map(Object.entries(EQUIPOS).map(([k, name]) => [fold(name), Number(k) as Equipo]));
const BY_PROGRAM = new Map(Object.entries(PROGRAMAS).map(([k, name]) => [fold(name), Number(k) as Programa]));

/** The catalog number of a request's equipment text, or null when it is not one of the four. */
export function equipoDe(texto: string): Equipo | null {
  return typeof texto === 'string' ? BY_TEXT.get(fold(texto)) ?? null : null;
}

/** The circuit number of a program name (Inicia, Puedo, Más, Avanza), or null. */
export function programaDe(nombre: string): Programa | null {
  return typeof nombre === 'string' ? BY_PROGRAM.get(fold(nombre)) ?? null : null;
}
