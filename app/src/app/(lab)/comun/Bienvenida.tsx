'use client';

// Primera vez y bienvenida. La app pregunta una sola cosa, «¿Es tu primera
// vez aquí?», y solo si la respuesta es sí guía en tres pasos sobre la pantalla real: dónde estás, qué es lo tuyo y
// cuál es tu próximo paso. Habla la abeja, en primera persona. Se puede saltar, y se puede volver a ver desde la Guía.
// La franja va en el flujo de la página, sobre el Inicio: no tapa nada ni bloquea la pantalla. Cada paso señala su
// lugar con un contorno ([data-ancla] en el Inicio de cada rol).
// Estructura de referencia: el tutorial por etapas de Football Manager. No se copia su texto ni su forma.
import { useEffect, useState } from 'react';
import { muestraBienvenida, pasosBienvenida, preguntaPrimeraVez } from '@/lib/lab/v2/guia';
import { ABEJAS } from '../arte';
import { primerNombre } from '../formato';
import { useMaqueta } from '../useMaqueta';

export default function Bienvenida() {
  const { estado, rol, personaId, lista, despachar } = useMaqueta();
  const [paso, setPaso] = useState(0);
  const pregunta = lista && preguntaPrimeraVez(personaId, estado);
  const guiando = lista && muestraBienvenida(personaId, estado);
  const pasos = rol ? pasosBienvenida(rol, primerNombre(personaId)) : [];
  const actual = pasos[Math.min(paso, pasos.length - 1)];
  const ancla = guiando ? actual?.ancla : null;

  useEffect(() => {
    if (!ancla) return;
    const lugar = document.querySelector<HTMLElement>(`[data-ancla="${ancla}"]`);
    if (!lugar) return;
    lugar.setAttribute('data-ancla-activa', '');
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // El primer paso no mueve la página: la franja y el título ya están a la vista.
    if (ancla !== 'titulo') lugar.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' });
    return () => lugar.removeAttribute('data-ancla-activa');
  }, [ancla]);

  if (!rol || (!pregunta && !guiando)) return null;
  const cerrar = () => { setPaso(0); despachar({ tipo: 'cerrarBienvenida' }); };
  return <aside className="m2-bienvenida" aria-label="Bienvenida" data-guiando={guiando || undefined}>
    {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
    <img className="m2-bienvenida-abeja" src={pregunta ? ABEJAS.saludo : ABEJAS.guia} alt="" width={72} height={72} decoding="async" />
    <div className="m2-bienvenida-texto">
      {pregunta ? <>
        <p className="m2-bienvenida-frase" role="status">¿Es tu primera vez aquí?</p>
        <div className="m2-bienvenida-acciones">
          <button type="button" className="m2-texto" onClick={() => despachar({ tipo: 'responderPrimeraVez', valor: 'si' })}>Sí, muéstrame</button>
          <button type="button" className="m2-texto" onClick={() => despachar({ tipo: 'responderPrimeraVez', valor: 'no' })}>Ya la conozco</button>
        </div>
      </> : <>
        <p className="m2-bienvenida-frase" role="status">{actual.texto}</p>
        <div className="m2-bienvenida-acciones">
          <span className="m2-nota">Paso {paso + 1} de {pasos.length}</span>
          {paso < pasos.length - 1
            ? <button type="button" className="m2-texto" onClick={() => setPaso(paso + 1)}>Siguiente</button>
            : <button type="button" className="m2-texto" onClick={cerrar}>Empezar</button>}
          {paso < pasos.length - 1 && <button type="button" className="m2-texto m2-bienvenida-saltar" onClick={cerrar}>Saltar</button>}
        </div>
      </>}
    </div>
  </aside>;
}
