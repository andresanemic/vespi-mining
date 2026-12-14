'use client';

// Primera vez y bienvenida. La app pregunta una sola cosa, «¿Es tu primera
// vez aquí?», y solo si la respuesta es sí guía en tres pasos sobre la pantalla real: dónde estás, qué es lo tuyo y
// cuál es tu próximo paso. Habla la abeja, en primera persona. Se puede saltar, y se puede volver a ver desde la Guía.
// La franja va en el flujo de la página, sobre el Inicio: no tapa nada ni bloquea la pantalla. Cada paso señala su
// lugar con un contorno ([data-ancla] en el Inicio de cada rol).
// Estructura de referencia: el tutorial por etapas de Football Manager. No se copia su texto ni su forma.
import { useEffect, useState } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import { muestraBienvenida, pasosBienvenida, preguntaPrimeraVez } from '@/lib/lab/v2/guia';
import { mensaje } from '@/lib/lab/v2/mensajes';
import { ABEJAS } from '../arte';
import { primerNombre } from '../formato';
import { useMaqueta } from '../useMaqueta';

const es = {
  bienvenida: 'Bienvenida', pregunta: '¿Es tu primera vez aquí?', si: 'Sí, muéstrame', no: 'Ya la conozco',
  paso: (n: number, de: number) => <>Paso {n} de {de}</>, siguiente: 'Siguiente', empezar: 'Empezar', saltar: 'Saltar',
};
const en: typeof es = {
  bienvenida: 'Welcome', pregunta: 'Is this your first time here?', si: 'Yes, show me', no: 'I already know it',
  paso: (n: number, de: number) => <>Step {n} of {de}</>, siguiente: 'Next', empezar: 'Start', saltar: 'Skip',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Bienvenida() {
  const { estado, rol, personaId, lista, despachar } = useMaqueta();
  const [paso, setPaso] = useState(0);
  const lang = useLang();
  const t = COPY[lang];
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
  return <aside className="m2-bienvenida" aria-label={t.bienvenida} data-guiando={guiando || undefined}>
    {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
    <img className="m2-bienvenida-abeja" src={pregunta ? ABEJAS.saludo : ABEJAS.guia} alt="" width={72} height={72} decoding="async" />
    <div className="m2-bienvenida-texto">
      {pregunta ? <>
        <p className="m2-bienvenida-frase" role="status">{t.pregunta}</p>
        <div className="m2-bienvenida-acciones">
          <button type="button" className="m2-texto" onClick={() => despachar({ tipo: 'responderPrimeraVez', valor: 'si' })}>{t.si}</button>
          <button type="button" className="m2-texto" onClick={() => despachar({ tipo: 'responderPrimeraVez', valor: 'no' })}>{t.no}</button>
        </div>
      </> : <>
        <p className="m2-bienvenida-frase" role="status">{mensaje(actual.texto, lang)}</p>
        <div className="m2-bienvenida-acciones">
          <span className="m2-nota">{t.paso(paso + 1, pasos.length)}</span>
          {paso < pasos.length - 1
            ? <button type="button" className="m2-texto" onClick={() => setPaso(paso + 1)}>{t.siguiente}</button>
            : <button type="button" className="m2-texto" onClick={cerrar}>{t.empezar}</button>}
          {paso < pasos.length - 1 && <button type="button" className="m2-texto m2-bienvenida-saltar" onClick={cerrar}>{t.saltar}</button>}
        </div>
      </>}
    </div>
  </aside>;
}
