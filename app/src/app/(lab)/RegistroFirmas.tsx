'use client';

// Certificado con la forma del recibo de /app (MobileContributions.tsx:1071-1105 y shell/receipt.css, Uso
// directo de sus clases): a la izquierda lo certificado, con el sello en la cabecera cuando la jefatura
// validó y una sola acción; a la derecha el «Registro de firmas» numerado, «Verificar certificado» y los
// datos plegados. La firma devuelta queda tachada en el registro con su comentario.
import Ayuda from './comun/Ayuda';
import EstadoCalidad from './comun/EstadoCalidad';
import { historial, siguienteRol, type Recibo } from '@/lib/lab/three-step';
import { useId, useRef, type ReactNode } from 'react';
import { conHora, dia, firmaDe, nombre, rolCargo } from './formato';
import { enManosDe } from '@/lib/lab/v2/tramite';
import { useMaqueta } from './useMaqueta';

export function QueNoAcredita() {
  return <details className="v-recibo-historia">
    <summary>Qué no acredita este certificado</summary>
    <p>Registra quién firmó qué y cuándo. Por sí solo no certifica la competencia de la persona.</p>
  </details>;
}

const etiquetaPaso = ['Solicitar', 'Certificar', 'Validar'] as const;

/** Un paso de la línea de firmas: el nodo y su nombre a la vista; quién firmó, cuándo y la devolución, en una
 * ventana emergente al mover el cursor sobre él, al enfocarlo con teclado o al tocarlo (popover nativo). Se abre con
 * el movimiento y no con la sola presencia del cursor: una hoja que aparece bajo un cursor quieto no abre ninguna ventana. */
function PasoFirma({ recibo, indice, estado, anulado = false, publica = false }: { recibo: Recibo; indice: 0 | 1 | 2; estado: 'firmado' | 'actual' | 'pendiente'; anulado?: boolean; publica?: boolean }) {
  const id = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const ventana = useRef<HTMLDivElement>(null);
  const paso = recibo.pasos[indice];
  const devoluciones = indice === 1 ? historial(recibo).filter(e => e.rol === 'instructor' && e.devuelta) : [];
  function ubicar() {
    const b = boton.current?.getBoundingClientRect();
    const v = ventana.current;
    if (!b || !v) return;
    const ancho = Math.min(280, window.innerWidth - 24);
    v.style.width = ancho + 'px';
    v.style.left = Math.max(12, Math.min(window.innerWidth - ancho - 12, b.left + b.width / 2 - ancho / 2)) + 'px';
    v.style.top = (b.bottom + 8) + 'px';
  }
  const mostrar = () => { ubicar(); if (!ventana.current?.matches(':popover-open')) ventana.current?.showPopover(); };
  const ocultar = () => { if (ventana.current?.matches(':popover-open')) ventana.current.hidePopover(); };
  return <li data-estado={estado} aria-current={estado === 'actual' ? 'step' : undefined}>
    <button ref={boton} type="button" className="m2-paso" popoverTarget={id} aria-describedby={id}
      onClick={ubicar} onFocus={evento => { if (evento.currentTarget.matches(':focus-visible')) mostrar(); }} onBlur={ocultar}
      onPointerMove={evento => { if (evento.pointerType === 'mouse' && !ventana.current?.matches(':popover-open')) mostrar(); }}
      onPointerLeave={evento => { if (evento.pointerType === 'mouse') ocultar(); }}>
      <span className="v-nodo" aria-hidden="true">
        {estado === 'firmado' ? (indice === 2 && !anulado ? <span className="v-cera" /> : <svg viewBox="0 0 20 20"><path d="m5 10.5 3.2 3.2L15 7" /></svg>) : indice + 1}
      </span>
      <span className="v-paso-texto"><strong>{etiquetaPaso[indice]}</strong>
        {/* Un paso firmado ya lo dice su marca: la palabra queda para el lector de pantalla y no se repite a la vista. */}
        {estado === 'firmado' ? <small className="sr-only">Firmado</small> : <small>{estado === 'actual' ? rolCargo[paso.rol] : 'Pendiente'}</small>}</span>
    </button>
    <div ref={ventana} id={id} popover="auto" role="tooltip" className="m2-ventana">
      <strong>{paso.fecha ? firmaDe[paso.rol].hecha : firmaDe[paso.rol].falta}</strong>
      <span>{rolCargo[paso.rol]} · {nombre(paso.personaId)}</span>
      {paso.fecha && <time dateTime={paso.fecha}>{conHora(paso.fecha)}</time>}
      {/* El comentario de una devolución es de trabajo: no sale en la verificación pública. */}
      {devoluciones.map((d, k) => <span key={k} className="m2-devuelta">{publica ? 'Devuelta por la jefatura y corregida.' : <>Devuelta por la jefatura: «{d.devuelta!.comentario}»</>}</span>)}
    </div>
  </li>;
}

/** Las tres firmas en la línea de pasos de /app (.v-pasos), con el detalle a pedido. */
export function LineaFirmas({ recibo, sellar = false, anulado = false, publica = false }: { recibo: Recibo; sellar?: boolean; anulado?: boolean; publica?: boolean }) {
  const firmados = recibo.pasos.filter(p => p.fecha).length;
  const completo = firmados === 3;
  return <figure className="v-pasos m2-linea-firmas" data-paso={completo ? 4 : firmados + 1} data-completo={completo || undefined} data-sellar={sellar || undefined} data-anulado={anulado || undefined}>
    <ol aria-label="Registro de firmas">
      {([0, 1, 2] as const).map(i => <PasoFirma key={i} recibo={recibo} indice={i} anulado={anulado} publica={publica}
        estado={recibo.pasos[i].fecha ? 'firmado' : i === firmados ? 'actual' : 'pendiente'} />)}
    </ol>
  </figure>;
}

/** Sello de la validación: .v-pasos con solo su leyenda, como en .v-recibo-aporte de /app. */
export function Registro({ sellar = false }: { sellar?: boolean }) {
  return <p className="m2-sello" data-sellar={sellar || undefined}><span className="v-cera v-cera-recibo" aria-hidden="true" />Validado por la jefatura</p>;
}

function frase(recibo: Recibo) {
  const alumno = nombre(recibo.alumnoId);
  if (recibo.pasos[1].fecha) return `${alumno} aprobó la evaluación ${recibo.programa} en ${recibo.equipo}.`;
  return `${alumno} solicitó la evaluación ${recibo.programa} en ${recibo.equipo}.`;
}

export default function RegistroFirmas({ recibo, sellar = false, publica = false, plegado = false, accion, children }: {
  recibo: Recibo;
  sellar?: boolean;
  /** Bajo la imagen de un certificado validado, el registro va plegado. */
  plegado?: boolean;
  /** En la vista pública de verificación no se enlaza a sí misma. */
  publica?: boolean;
  accion?: ReactNode;
  children?: ReactNode;
}) {
  const turno = siguienteRol(recibo);
  const { estado, personaId } = useMaqueta();
  const enManos = enManosDe(recibo, estado);
  const calidad = estado.calidad[recibo.id];
  const anulado = calidad?.estado === 'anulada' ? calidad : null;
  const devuelto = Boolean(recibo.devoluciones?.length) && turno === 'instructor';
  // Mostrar lo que decide: el sello, qué acredita, su estado y una acción; las firmas abajo con detalle a
  // pedido; verificar, datos y «qué no acredita» al pie como acciones de texto.
  const registro = <>
    <div className="v-recibo-aporte">
      {!turno && (anulado ? <p className="m2-sello" data-anulado><span>Anulado el <span className="m2-junto">{anulado.fecha ? dia(anulado.fecha) : ''}</span></span></p> : <Registro sellar={sellar} />)}
      <p className="v-recibo-etiqueta"><span>Certificado VM-{recibo.numero}</span><Ayuda clave="certificado" /></p>
      <p className="m2-frase">{anulado ? `Este certificado de ${nombre(recibo.alumnoId)} (${recibo.programa}, ${recibo.equipo}) ya no acredita una autorización.` : frase(recibo)}</p>
      <EstadoCalidad recibo={recibo} />
      {turno && <p className="m2-estado-firma" role="status">
        {devuelto ? 'Devuelto al instructor.' : enManos ? <>Paso {recibo.pasos.findIndex(p => p.rol === turno) + 1} de 3. {!publica && enManos.personaId === personaId
          ? <>Espera tu {turno === 'jefatura' ? 'validación' : turno === 'instructor' ? 'certificación' : 'firma'}</> : <>Espera a {nombre(enManos.personaId)}</>} desde el <span className="m2-junto">{dia(enManos.desde)}</span>.</> : null}
      </p>}
    </div>
    <LineaFirmas recibo={recibo} sellar={sellar} anulado={Boolean(anulado)} publica={publica} />
  </>;
  return <article className="v-recibo-columnas m2-certificado" data-anulado={anulado ? true : undefined} data-plegado={plegado || undefined} aria-label={'Certificado VM-' + recibo.numero}>
    {/* Justo después de la tercera firma el registro se abre una vez, para que el sello se imprima a la vista;
        al volver a abrir el certificado está plegado. */}
    {plegado ? <details className="v-recibo-historia m2-registro-plegado" open={sellar || undefined}><summary>Registro de firmas</summary>{registro}</details> : registro}
    {accion}
    {children}
    <footer className="m2-certificado-pie">
      {/* La verificación pública solo muestra certificados con sus tres firmas: antes de eso el enlace no llevaría a nada. */}
      {!publica && recibo.pasos[2].fecha && <a className="mobile-text-action" href={'?verificar=' + recibo.id}>Verificar certificado</a>}
      <details className="v-recibo-historia">
        <summary>Datos del certificado</summary>
        <dl className="mobile-details">
          <dt>Identificador</dt><dd>VM-{recibo.numero}</dd>
          <dt>Equipo</dt><dd>{recibo.equipo}</dd>
          {!publica && <><dt>Instrucción</dt><dd>{recibo.tema}</dd></>}
        </dl>
      </details>
      <QueNoAcredita />
    </footer>
  </article>;
}
