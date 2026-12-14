'use client';

// Perfil del instructor: ficha con visibilidad por campo, «Promedio asignado por alumnos» y las
// anotaciones recibidas.
import { promedioInstructor } from '@/lib/lab/v2/indicadores';
import TarjetaPersona from '../comun/TarjetaPersona';
import FichaPersona from '../FichaPersona';
import { dia, nombre } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';

const nota = (n: number) => n.toFixed(1).replace('.', ',');

export default function Perfil() {
  const { estado, personaId } = useMaqueta();
  const promedio = promedioInstructor(estado.evaluacionesInstructor, personaId);
  const recibidas = estado.evaluacionesInstructor.filter(e => e.instructorId === personaId);
  return <>
    <TarjetaPersona personaId={personaId} />
    <section className="m2-seccion" aria-labelledby="m2-promedio">
      <h2 id="m2-promedio">Promedio asignado por alumnos</h2>
      {/* La nota manda y su escala está a la vista; cada opinión es una tarjeta con quién, cuándo y cuánto. Antes era
          una cifra con una línea gris y citas con una raya al costado. */}
      <div className="m2-promedio">
        <p className="m2-promedio-cifra"><strong className="m2-cifra">{promedio !== null ? nota(promedio) : 'Sin notas'}</strong>
          {promedio !== null && <span>de 7,0</span>}</p>
        <div className="m2-promedio-escala">
          <span>{recibidas.length === 1 ? '1 evaluación' : `${recibidas.length} evaluaciones`} de tus alumnos</span>
          <span className="m2-promedio-barra" aria-hidden="true"><span style={{ width: promedio !== null ? `${((promedio - 1) / 6) * 100}%` : 0 }} /></span>
          <span className="m2-promedio-extremos" aria-hidden="true"><span>1,0</span><span>7,0</span></span>
        </div>
      </div>
      <ul className="m2-opiniones">{recibidas.map(e => <li key={e.operadorId + e.fecha}>
        <div className="m2-opinion-cabeza">
          <strong>{nombre(e.operadorId)}</strong>
          <time dateTime={e.fecha}>{dia(e.fecha)}</time>
          <span className="m2-opinion-nota" aria-label={`Nota ${nota(e.calificacion)}`}>{nota(e.calificacion)}</span>
        </div>
        <p>{e.anotacion}</p>
      </li>)}</ul>
    </section>
    <Accesos ids={['beneficios']} />
    <FichaPersona personaId={personaId} />
  </>;
}
