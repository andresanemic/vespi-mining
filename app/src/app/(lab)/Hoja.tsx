'use client';

// Portado de V1/Hoja.tsx:1-45 (diálogo con foco a la cabecera, Escape cierra, el foco vuelve a
// quien la abrió). Cambios: clases m2-, entrada solo cuando se abre a mano (una hoja abierta por URL
// aparece quieta), bloqueo del scroll del fondo mientras está abierta (referencia: patrones/09 y
// blockchain-lab-uai MuestrarioFichaDialog.tsx:132, que restaura con overflow = '').
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from '@phosphor-icons/react';
import { useLang } from '@/lib/i18n';

const reducido = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Hoja({ titulo, ayuda, onCerrar, puedeCerrar, children, animar = false, className = '', ancho = 'normal' }: {
  titulo: string;
  /** El signo de ayuda del término que nombra el título, junto a él. */
  ayuda?: ReactNode;
  onCerrar: () => void;
  /** Quien abrió la hoja puede negarse a cerrarla (una firma en curso): entonces no se anima ni se oculta. */
  puedeCerrar?: () => boolean;
  children: ReactNode;
  animar?: boolean;
  className?: string;
  ancho?: 'normal' | 'amplio';
}) {
  const id = useId();
  const lang = useLang();
  const dialogo = useRef<HTMLDialogElement>(null);
  const cabecera = useRef<HTMLHeadingElement>(null);
  const cerrando = useRef(false);
  const salida = useRef<Animation | null>(null);
  const rescate = useRef(0);
  // El cierre lee siempre lo último que pasó quien abrió la hoja.
  const props = useRef({ onCerrar, puedeCerrar, animar });
  useEffect(() => { props.current = { onCerrar, puedeCerrar, animar }; });

  useEffect(() => {
    const ventana = dialogo.current;
    const anterior = document.activeElement;
    ventana?.showModal();
    document.documentElement.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(rescate.current);
      salida.current?.cancel();
      ventana?.close();
      document.documentElement.style.overflow = '';
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => { cabecera.current?.focus(); }, [titulo]);

  /** Vuelve a su lugar desde un arrastre de `dy` px, con el ritmo de la entrada; con movimiento reducido, sin animar. */
  const volver = useCallback((dy: number) => {
    const ventana = dialogo.current;
    if (!ventana) return;
    ventana.style.transition = '';
    ventana.style.translate = '';
    if (dy > 6 && !reducido()) void ventana.animate({ translate: [`0 ${dy}px`, '0 0'] }, { duration: 320, easing: 'cubic-bezier(.22, 1, .36, 1)' }).finished.catch(() => {});
  }, []);

  /** El cierre, una sola operación para la X, Escape, el fondo y el gesto: pide permiso a quien abrió la hoja, anima,
   * navega y, si la hoja sigue montada después, vuelve a mostrarla y a responder. Llamarlo dos veces es una. */
  const cerrar = useCallback((dy = 0) => {
    const ventana = dialogo.current;
    if (!ventana || cerrando.current) return;
    if (props.current.puedeCerrar && !props.current.puedeCerrar()) { volver(dy); return; }
    cerrando.current = true;
    ventana.inert = true;
    const terminar = () => {
      salida.current = null;
      props.current.onCerrar();
      rescate.current = window.setTimeout(() => {
        if (!ventana.isConnected || !ventana.open) return;
        ventana.getAnimations().forEach(a => a.cancel());
        ventana.style.translate = '';
        ventana.inert = false;
        cerrando.current = false;
      }, 250);
    };
    if ((!props.current.animar && !dy) || reducido()) { ventana.style.translate = ''; terminar(); return; }
    try {
      // El ritmo de salida de /app (--v-leave). Desde un arrastre, la hoja sigue bajando desde donde la dejó el dedo.
      salida.current = dy
        ? ventana.animate({ translate: [`0 ${dy}px`, '0 110%'], opacity: [1, .6] }, { duration: 300, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' })
        : ventana.animate({ opacity: [1, 0], translate: ['0 0', '0 18px'] }, { duration: 220, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
      ventana.style.translate = '';
      salida.current.finished.then(terminar, terminar);
    } catch { terminar(); }
  }, [volver]);

  // En el teléfono la hoja se cierra deslizándola hacia abajo. El gesto sigue a un solo dedo,
  // empieza con la hoja arriba del todo y no parte desde un campo ni desde el visor de un documento. Un gesto
  // cancelado por el sistema devuelve la hoja a su lugar; solo un final válido la cierra. Mientras el dedo arrastra,
  // el navegador no estira la hoja por su cuenta (en iOS ese rebote dejaba un hueco sobre la cabecera): el oyente no
  // es pasivo y decide en el mismo evento, desde el primer movimiento.
  useEffect(() => {
    const ventana = dialogo.current;
    if (!ventana) return;
    let gesto: { dedo: number; y: number; t: number; dy: number } | null = null;
    const dedo = (lista: TouchList) => gesto ? [...lista].find(t => t.identifier === gesto!.dedo) : undefined;
    const ventanasDeFirma = () => ventana.querySelectorAll<HTMLElement>('.m2-ventana:popover-open').forEach(v => v.hidePopover());
    function inicio(evento: TouchEvent) {
      if (gesto || window.innerWidth > 900 || evento.touches.length !== 1 || cerrando.current || ventana!.scrollTop > 0) return;
      if (evento.target instanceof Element && evento.target.closest('input, textarea, select, .m2-visor, [data-no-arrastrar]')) return;
      const toque = evento.touches[0];
      gesto = { dedo: toque.identifier, y: toque.clientY, t: evento.timeStamp, dy: 0 };
    }
    function mover(evento: TouchEvent) {
      ventanasDeFirma();
      const toque = dedo(evento.touches);
      if (!gesto || !toque) return;
      const dy = toque.clientY - gesto.y;
      // Hacia arriba antes de bajar, o con el contenido ya desplazado, el gesto es del contenido.
      if ((dy < 0 && gesto.dy === 0) || ventana!.scrollTop > 0) { const antes = gesto.dy; gesto = null; volver(antes); return; }
      gesto.dy = Math.max(0, dy);
      if (evento.cancelable) evento.preventDefault();
      ventana!.style.transition = 'none';
      ventana!.style.translate = gesto.dy > 6 ? `0 ${gesto.dy}px` : '';
    }
    function fin(evento: TouchEvent) {
      if (!gesto || !dedo(evento.changedTouches)) return;
      const { dy, t } = gesto;
      gesto = null;
      const rapido = dy / Math.max(1, evento.timeStamp - t) > .55;
      if (dy >= 110 || (rapido && dy > 44)) cerrar(dy); else volver(dy);
    }
    function cancelar(evento: TouchEvent) {
      if (!gesto || !dedo(evento.changedTouches)) return;
      const { dy } = gesto;
      gesto = null;
      volver(dy);
    }
    ventana.addEventListener('touchstart', inicio, { passive: true });
    ventana.addEventListener('touchmove', mover, { passive: false });
    ventana.addEventListener('touchend', fin);
    ventana.addEventListener('touchcancel', cancelar);
    return () => {
      ventana.removeEventListener('touchstart', inicio);
      ventana.removeEventListener('touchmove', mover);
      ventana.removeEventListener('touchend', fin);
      ventana.removeEventListener('touchcancel', cancelar);
    };
  }, [cerrar, volver]);

  return <dialog className={`m2-hoja ${className}`} data-ancho={ancho} data-animar={animar || undefined} aria-labelledby={id} ref={dialogo}
    /* Al desplazar la hoja con la rueda o el dedo, la ventana de detalle de una firma se cierra: quedaba flotando lejos
       de su paso. No se usa el evento de desplazamiento: también lo dispara la propia hoja al acomodarse, y cerraba la
       ventana recién abierta. */
    onWheel={evento => { for (const v of evento.currentTarget.querySelectorAll<HTMLElement>('.m2-ventana:popover-open')) v.hidePopover(); }}
    onCancel={evento => { evento.preventDefault(); cerrar(); }}
    onClick={evento => { if (evento.target === evento.currentTarget) cerrar(); }}
    onClickCapture={evento => {
      if (evento.target instanceof Element && evento.target.closest('[data-cerrar-hoja]')) {
        evento.stopPropagation();
        cerrar();
      }
    }}>
    <div className="m2-hoja-cuerpo">
      <div className="m2-hoja-cabecera">
        {ayuda ? <div className="m2-con-ayuda"><h2 id={id} ref={cabecera} tabIndex={-1}>{titulo}</h2>{ayuda}</div> : <h2 id={id} ref={cabecera} tabIndex={-1}>{titulo}</h2>}
        <button type="button" className="m2-icono" data-cerrar-hoja aria-label={lang === 'es' ? 'Cerrar' : 'Close'}><X size={20} aria-hidden="true" /></button>
      </div>
      {children}
    </div>
  </dialog>;
}
