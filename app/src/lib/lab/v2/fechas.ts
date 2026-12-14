// Dates on screen. Spanish keeps the form the app always had (07-12-2026, with word joiners so it never breaks across
// lines). English writes the month in letters (7 Dec 2026), because 07-12-2026 reads as July in English; the parts go
// with no-break spaces, for the same reason the Spanish form carries word joiners.
import type { Lang } from '../../i18n';

const NB = '\u00a0';
const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MESES_LARGOS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fechaDia = new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
// The time is Santiago's, like the Spanish form with its hour.
const enSantiago = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });
const aFecha = (fecha: string) => new Date(fecha.length === 10 ? fecha + 'T12:00:00Z' : fecha);

/** A date in the language of the screen. `corta`: the day with its month abbreviated; `larga`: the month spelled out;
 * `hora`: the day and the time in Santiago. */
export function formatoFecha(fecha: string, lang: Lang, forma: 'corta' | 'larga' | 'hora' = 'corta'): string {
  const cuando = aFecha(fecha);
  if (lang === 'es') return fechaDia.format(cuando).replaceAll('-', '\u2060-\u2060');
  if (forma === 'hora') {
    const partes = Object.fromEntries(enSantiago.formatToParts(cuando).map(p => [p.type, p.value]));
    return `${Number(partes.day)}${NB}${MESES[Number(partes.month) - 1]}${NB}${partes.year}, ${partes.hour}:${partes.minute}`;
  }
  const [dia, mes, anio] = [cuando.getUTCDate(), cuando.getUTCMonth(), cuando.getUTCFullYear()];
  return `${dia}${NB}${(forma === 'larga' ? MESES_LARGOS : MESES)[mes]}${NB}${anio}`;
}

/** The dates a text of the logic carries (dd-mm-yyyy, with or without word joiners), written the English way. */
export function fechaEnTexto(texto: string): string {
  return texto.replace(/\b(\d{2})\u2060?-\u2060?(\d{2})\u2060?-\u2060?(\d{4})\b/g, (_, d: string, m: string, a: string) => `${Number(d)}${NB}${MESES[Number(m) - 1]}${NB}${a}`);
}
