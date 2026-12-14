'use client';

// Ayuda en el lugar: un signo junto al término que puede no entenderse, que
// abre una explicación de dos líneas. Se alcanza con Tab, se abre con Enter o con un toque, y se cierra con Escape
// o tocando fuera. Misma ventana emergente que el detalle de una firma (RegistroFirmas.tsx, popover nativo).
// El signo no es un acceso circular: es un cuadro de esquinas suaves, con su área de toque de 44 px.
import { useId, useRef } from 'react';
import { useLang } from '@/lib/i18n';
import { AYUDAS, type ClaveAyuda } from '@/lib/lab/v2/guia';
import { mensaje } from '@/lib/lab/v2/mensajes';

export default function Ayuda({ clave }: { clave: ClaveAyuda }) {
  const id = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const ventana = useRef<HTMLSpanElement>(null);
  const lang = useLang();
  const termino = mensaje(AYUDAS[clave].termino, lang);
  const texto = mensaje(AYUDAS[clave].texto, lang);
  function ubicar() {
    const b = boton.current?.getBoundingClientRect();
    const v = ventana.current;
    if (!b || !v) return;
    const ancho = Math.min(300, window.innerWidth - 24);
    v.style.width = ancho + 'px';
    v.style.left = Math.max(12, Math.min(window.innerWidth - ancho - 12, b.left + b.width / 2 - ancho / 2)) + 'px';
    v.style.top = (b.bottom + 4) + 'px';
  }
  return <span className="m2-ayuda">
    <button ref={boton} type="button" className="m2-ayuda-signo" popoverTarget={id} aria-label={(lang === 'es' ? 'Ayuda: ' : 'Help: ') + termino} onClick={ubicar} onKeyDown={ubicar}>
      {/* Un signo de interrogación de texto, nítido a cualquier tamaño: el ícono dibujado dentro de otro marco se veía borroso. */}
      <span aria-hidden="true">?</span>
    </button>
    <span ref={ventana} id={id} popover="auto" role="note" className="m2-ventana m2-ayuda-ventana">
      <strong>{termino}</strong>
      <span>{texto}</span>
    </span>
  </span>;
}
