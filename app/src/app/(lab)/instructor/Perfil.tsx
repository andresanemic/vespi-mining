'use client';

// Perfil del instructor: ficha con visibilidad por campo, «Promedio asignado por alumnos» y las
// anotaciones recibidas.
import { promedioInstructor } from '@/lib/lab/v2/indicadores';
import TarjetaPersona from '../comun/TarjetaPersona';
import FichaPersona from '../FichaPersona';
import { dia, nombre } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

const nota = (n: number) => n.toFixed(1).replace('.', ',');
const es = {
  nota, titulo: 'Promedio asignado por alumnos', sinNotas: 'Sin notas', de7: 'de 7,0', uno: '1,0', siete: '7,0',
  evaluaciones: (n: number) => <>{n === 1 ? '1 evaluación' : `${n} evaluaciones`} de tus alumnos</>, notaDe: (n: string) => `Nota ${n}`,
};
const en: typeof es = {
  nota: (n: number) => n.toFixed(1), titulo: 'Average rating from trainees', sinNotas: 'No ratings', de7: 'out of 7.0', uno: '1.0', siete: '7.0',
  evaluaciones: (n: number) => <>{n === 1 ? '1 rating' : `${n} ratings`} from your trainees</>, notaDe: (n: string) => `Rating ${n}`,
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Perfil() {
  const { estado, personaId } = useMaqueta();
  const promedio = promedioInstructor(estado.evaluacionesInstructor, personaId);
  const recibidas = estado.evaluacionesInstructor.filter(e => e.instructorId === personaId);
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <TarjetaPersona personaId={personaId} />
    <section className="m2-seccion" aria-labelledby="m2-promedio">
      <h2 id="m2-promedio">{t.titulo}</h2>
      {/* La nota manda y su escala está a la vista; cada opinión es una tarjeta con quién, cuándo y cuánto. Antes era
          una cifra con una línea gris y citas con una raya al costado. */}
      <div className="m2-promedio">
        <p className="m2-promedio-cifra"><strong className="m2-cifra">{promedio !== null ? t.nota(promedio) : t.sinNotas}</strong>
          {promedio !== null && <span>{t.de7}</span>}</p>
        <div className="m2-promedio-escala">
          <span>{t.evaluaciones(recibidas.length)}</span>
          <span className="m2-promedio-barra" aria-hidden="true"><span style={{ width: promedio !== null ? `${((promedio - 1) / 6) * 100}%` : 0 }} /></span>
          <span className="m2-promedio-extremos" aria-hidden="true"><span>{t.uno}</span><span>{t.siete}</span></span>
        </div>
      </div>
      <ul className="m2-opiniones">{recibidas.map(e => <li key={e.operadorId + e.fecha}>
        <div className="m2-opinion-cabeza">
          <strong>{nombre(e.operadorId)}</strong>
          <time dateTime={e.fecha}>{dia(e.fecha, lang)}</time>
          <span className="m2-opinion-nota" aria-label={t.notaDe(t.nota(e.calificacion))}>{t.nota(e.calificacion)}</span>
        </div>
        <p>{mensaje(e.anotacion, lang)}</p>
      </li>)}</ul>
    </section>
    <Accesos ids={['beneficios']} />
    <FichaPersona personaId={personaId} />
  </>;
}
