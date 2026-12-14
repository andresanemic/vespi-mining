// The English of the seed data. Areas, role titles, equipment, topics and programs stay in Spanish inside the logic
// (they are keys: the logic compares them, and its tests read them in Spanish); the screen shows them through
// `etiqueta`. The four programs are proper names and keep theirs.
import type { Lang } from '../../i18n';

export type TipoEtiqueta = 'area' | 'cargo' | 'equipo' | 'tema' | 'programa';

export const ETIQUETAS: Record<TipoEtiqueta, Record<string, string>> = {
  area: {},
  cargo: {},
  equipo: {},
  tema: {},
  programa: {},
};

/** The English label of a seed value, or the value itself in Spanish. A value typed by a person comes back as typed. */
export function etiqueta(tipo: TipoEtiqueta, valorEs: string, lang: Lang): string {
  if (lang === 'es' || !valorEs) return valorEs;
  return ETIQUETAS[tipo][valorEs] ?? valorEs;
}
