// The English of the seed data. Areas, role titles, equipment, topics and programs stay in Spanish inside the logic
// (they are keys: the logic compares them, and its tests read them in Spanish); the screen shows them through
// `etiqueta`. The four programs are proper names and keep theirs; a line elsewhere explains each one.
import type { Lang } from '../../i18n';

export type TipoEtiqueta = 'area' | 'cargo' | 'equipo' | 'tema' | 'programa';

export const ETIQUETAS: Record<TipoEtiqueta, Record<string, string>> = {
  area: { Transporte: 'Haulage', Carguío: 'Loading', Servicios: 'Services', Perforación: 'Drilling' },
  cargo: {
    'Operador de camión de extracción (CAEX)': 'Haul truck operator (CAEX)', 'Operadora de camión de extracción (CAEX)': 'Haul truck operator (CAEX)',
    Palero: 'Shovel operator', Palera: 'Shovel operator',
    'Operador de equipo de servicio': 'Service equipment operator', 'Operadora de equipo de servicio': 'Service equipment operator',
    'Operador de perforadora': 'Drill operator', 'Operadora de perforadora': 'Drill operator',
    'Operador de equipos': 'Equipment operator', 'Operadora de equipos': 'Equipment operator',
    'Instructor de equipos': 'Equipment instructor', 'Instructora de equipos': 'Equipment instructor',
    'Jefe de instrucción': 'Head of training', 'Jefa de instrucción': 'Head of training',
    'Instructor de terreno': 'Field instructor',
  },
  equipo: { 'CAEX serie E': 'CAEX E series', 'Pala de carguío': 'Loading shovel', 'Camión de servicios': 'Service truck', Perforadora: 'Drill rig' },
  tema: {
    'Evaluación de operación en transporte': 'Operation evaluation in haulage', 'Evaluación de operación en carguío': 'Operation evaluation in loading',
    'Evaluación de operación en servicios': 'Operation evaluation in services', 'Evaluación de operación en perforación': 'Operation evaluation in drilling',
    'Evaluación de operación en faena': 'Operation evaluation on site',
    'Operación en una nueva serie de CAEX': 'Operating a new CAEX series', 'Instrucción inicial en carguío': 'Initial training in loading',
    'Lectura del panel digital de perforación': 'Reading the digital drilling panel', 'Reinstrucción en procedimientos de servicios': 'Retraining in service procedures',
    'Inspección de equipos': 'Equipment inspection',
    'Operación en una nueva serie de cargadores': 'Operating a new series of loaders', 'Instrucción inicial en transporte': 'Initial training in haulage',
    'Lectura del panel digital de equipos': 'Reading the digital equipment panel', 'Reinstrucción en procedimientos de perforación': 'Retraining in drilling procedures',
  },
  programa: { Inicia: 'Inicia', Puedo: 'Puedo', Más: 'Más', Avanza: 'Avanza' },
};

/** The English label of a seed value, or the value itself in Spanish. A value typed by a person comes back as typed. */
export function etiqueta(tipo: TipoEtiqueta, valorEs: string, lang: Lang): string {
  if (lang === 'es' || !valorEs) return valorEs;
  return ETIQUETAS[tipo][valorEs] ?? valorEs;
}
