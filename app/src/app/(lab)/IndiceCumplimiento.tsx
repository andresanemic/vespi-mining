'use client';

// Índice de cumplimiento de 0 a 100 con sus cuatro componentes por texto.
// Anillo SVG:
// :214-216 (.ring, .track, .prog) y :778-787 (stroke-dashoffset = C × (1 − valor)), sin su paleta ni su
// cuenta regresiva.
import { Pause, Play } from '@phosphor-icons/react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { indiceCumplimiento } from '@/lib/lab/v2/indice';
import Ayuda from './comun/Ayuda';
import { useMaqueta } from './useMaqueta';

const nombres = { autorizaciones: 'Autorizaciones vigentes', renovaciones: 'Renovaciones a tiempo', lecturas: 'Lecturas confirmadas', brechas: 'Brechas cerradas' };

export function AnilloIndice({ valor, tamano = 96 }: { valor: number; tamano?: number }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  return <svg className="m2-anillo" width={tamano} height={tamano} viewBox="0 0 40 40" aria-hidden="true">
    <circle className="m2-anillo-pista" cx="20" cy="20" r={r} />
    <circle className="m2-anillo-avance" cx="20" cy="20" r={r} strokeDasharray={c.toFixed(2)} strokeDashoffset={(c * (1 - valor / 100)).toFixed(2)} />
  </svg>;
}

const escritorio = (oyente: () => void) => {
  const consulta = window.matchMedia('(min-width: 901px)');
  consulta.addEventListener('change', oyente);
  return () => consulta.removeEventListener('change', oyente);
};
const quieto = (oyente: () => void) => {
  const consulta = window.matchMedia('(prefers-reduced-motion: reduce)');
  consulta.addEventListener('change', oyente);
  return () => consulta.removeEventListener('change', oyente);
};

/** Los cuatro componentes en una tarjeta que muestra uno a la vez y avanza sola cada 5 s.
 * Se pausa con su botón, al pasar el cursor, al enfocar o al tocar, y no avanza con prefers-reduced-motion
 * (WCAG 2.2.2). Puntos para elegir. */
function Componentes({ componentes }: { componentes: Record<keyof typeof nombres, number> }) {
  const claves = Object.keys(nombres) as (keyof typeof nombres)[];
  const [actual, setActual] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [encima, setEncima] = useState(false);
  const reducido = useSyncExternalStore(quieto, () => window.matchMedia('(prefers-reduced-motion: reduce)').matches, () => true);
  // En escritorio caben los cuatro: van a la vista, rótulo sobre cifra. El carrusel queda para el teléfono.
  const ancho = useSyncExternalStore(escritorio, () => window.matchMedia('(min-width: 901px)').matches, () => false);
  const avanza = !pausa && !encima && !reducido && !ancho;
  useEffect(() => {
    if (!avanza) return;
    const reloj = window.setInterval(() => setActual(n => (n + 1) % claves.length), 5000);
    return () => window.clearInterval(reloj);
  }, [avanza, claves.length]);
  if (ancho) return <dl className="m2-componentes" aria-label="Componentes del índice">
    {claves.map(clave => <div key={clave}>
      <dt className="m2-dato-rotulo">{nombres[clave]}</dt>
      <dd className="m2-dato-cifra"><strong>{Math.round(componentes[clave])}</strong> de 25 puntos</dd>
    </div>)}
  </dl>;
  return <div className="m2-carrusel" aria-roledescription="carrusel" aria-label="Componentes del índice"
    onPointerEnter={() => setEncima(true)} onPointerLeave={() => setEncima(false)}
    onFocus={() => setEncima(true)} onBlur={evento => { if (!evento.currentTarget.contains(evento.relatedTarget)) setEncima(false); }}>
    <div className="m2-carrusel-ventana">
      <ul className="m2-carrusel-pista" style={{ transform: `translateX(-${actual * 100}%)` }} aria-live={avanza ? 'off' : 'polite'}>
        {claves.map((clave, i) => <li key={clave} aria-hidden={i !== actual} aria-roledescription="componente" aria-label={`${i + 1} de ${claves.length}`}>
          <span className="m2-dato-rotulo">{nombres[clave]}</span>
          <span className="m2-dato-cifra"><strong>{Math.round(componentes[clave])}</strong> de 25 puntos</span>
        </li>)}
      </ul>
    </div>
    <div className="m2-carrusel-controles">
      <div className="m2-puntos" role="group" aria-label="Elegir componente">
        {claves.map((clave, i) => <button key={clave} type="button" aria-label={`${nombres[clave]}, ${i + 1} de ${claves.length}`}
          aria-pressed={i === actual} onClick={() => { setActual(i); setPausa(true); }}><span /></button>)}
      </div>
      {!reducido && <button type="button" className="m2-pausa" aria-label={pausa ? 'Reanudar' : 'Pausar'} onClick={() => setPausa(p => !p)}>
        {pausa ? <Play size={16} weight="fill" aria-hidden="true" /> : <Pause size={16} weight="fill" aria-hidden="true" />}
      </button>}
    </div>
  </div>;
}

export default function IndiceCumplimiento({ personaId }: { personaId: string }) {
  const { estado } = useMaqueta();
  const { total, componentes } = indiceCumplimiento(personaId, estado);
  return <section className="m2-indice-cuerpo" aria-labelledby="m2-indice-titulo">
    <header className="m2-indice-cabecera">
      <div className="m2-indice-cifra">
        <AnilloIndice valor={total ?? 0} tamano={64} />
        {total !== null && <strong className="m2-cifra">{total}</strong>}
      </div>
      <div>
        <div className="m2-con-ayuda"><h2 id="m2-indice-titulo">Índice de cumplimiento</h2><Ayuda clave="indice" /></div>
        <p className="m2-nota">{total === null ? 'Sin datos' : 'Sobre 100 puntos'}</p>
      </div>
    </header>
    <Componentes componentes={componentes} />
  </section>;
}
