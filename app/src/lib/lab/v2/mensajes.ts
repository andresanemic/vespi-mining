// The English of what the logic says. The logic keeps its errors and texts in Spanish (its tests compare them that
// way); the screen shows them through `mensaje`, which finds the English by the Spanish text itself: first as an
// exact text, then as one of the patterns for texts the logic builds with names, numbers and data.
import type { Lang } from '../../i18n';

type Patron = [RegExp, (...partes: string[]) => string];

/** Spanish text → English text, for the texts the logic writes whole. */
export const EXACTOS: Record<string, string> = {};

/** The texts the logic builds: each pattern takes the Spanish, and its captures go through `dato` when they are data. */
export const PATRONES: Patron[] = [];

/** The English of a text the logic produced, or the text itself in Spanish. Unknown texts come back unchanged. */
export function mensaje(texto: string, lang: Lang): string {
  if (lang === 'es' || !texto) return texto;
  const exacto = EXACTOS[texto];
  if (exacto !== undefined) return exacto;
  for (const [patron, traducir] of PATRONES) {
    const hallado = patron.exec(texto);
    if (hallado) return traducir(...hallado.slice(1));
  }
  return texto;
}
