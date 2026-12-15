'use client';

// Certificado con la forma del recibo de /app (MobileContributions.tsx:1071-1105 y shell/receipt.css, Uso
// directo de sus clases): a la izquierda lo certificado, con el sello en la cabecera cuando la jefatura
// validó y una sola acción; a la derecha el «Registro de firmas» numerado, «Verificar certificado» y los
// datos plegados. La firma devuelta queda tachada en el registro con su comentario.
import Ayuda from './comun/Ayuda';
import EstadoCalidad from './comun/EstadoCalidad';
import { historial, siguienteRol, type Recibo } from '@/lib/lab/three-step';
import { useId, useRef, type ReactNode } from 'react';
import { conHora, dia, FIRMA_DE, nombre, ROL_CARGO } from './formato';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { enManosDe } from '@/lib/lab/v2/tramite';
import { useMaqueta } from './useMaqueta';
import { esSembrado, type PasoCadena } from '@/lib/lab/v2/anclajes';
import { chainConfig } from '@/lib/chain/config';
import { ancladaDe, useRegistroFirmas, visitCredential } from './comun/firmas';
import { verifyLink } from '@/lib/chain/credential';

const PASOS_CADENA: readonly PasoCadena[] = ['request', 'certify', 'validate'];
const EXPLORADOR = 'https://stellar.expert/explorer/testnet/';

const es = {
  queNo: 'Qué no acredita este certificado',
  queNoTexto: 'Registra quién firmó qué y cuándo. Por sí solo no certifica la competencia de la persona.',
  pasos: ['Solicitar', 'Certificar', 'Validar'] as readonly string[],
  firmado: 'Firmado', pendiente: 'Pendiente',
  devueltaPublica: 'Devuelta por la jefatura y corregida.',
  devuelta: (comentario: string) => <>Devuelta por la jefatura: «{comentario}»</>,
  registro: 'Registro de firmas',
  validado: 'Validado por la jefatura',
  aprobo: (alumno: string, programa: string, equipo: string) => `${alumno} aprobó la evaluación ${programa} en ${equipo}.`,
  solicito: (alumno: string, programa: string, equipo: string) => `${alumno} solicitó la evaluación ${programa} en ${equipo}.`,
  anuladoEl: 'Anulado el ',
  certificado: (numero: string) => <>Certificado VM-{numero}</>,
  certificadoNombre: (numero: string) => 'Certificado VM-' + numero,
  yaNoAcredita: (alumno: string, programa: string, equipo: string) => `Este certificado de ${alumno} (${programa}, ${equipo}) ya no acredita una autorización.`,
  devuelto: 'Devuelto al instructor.',
  paso: (n: number) => <>Paso {n} de 3. </>,
  esperaTu: (turno: string) => <>Espera tu {turno === 'jefatura' ? 'validación' : turno === 'instructor' ? 'certificación' : 'firma'}</>,
  esperaA: (quien: string) => <>Espera a {quien}</>,
  desde: ' desde el ',
  verificar: 'Verificar certificado',
  datos: 'Datos del certificado',
  identificador: 'Identificador', equipo: 'Equipo', instruccion: 'Instrucción',
  anclado: 'Anclado en Stellar', demo: 'Firma de demostración', contrato: 'Ver el contrato de anclaje',
};
const en: typeof es = {
  queNo: 'What this certificate does not attest',
  queNoTexto: 'It records who signed what and when. On its own it does not certify the person’s competence.',
  pasos: ['Request', 'Certify', 'Validate'],
  firmado: 'Signed', pendiente: 'Pending',
  devueltaPublica: 'Returned by the supervisor and corrected.',
  devuelta: (comentario: string) => <>Returned by the supervisor: “{comentario}”</>,
  registro: 'Signature record',
  validado: 'Validated by the supervisor',
  aprobo: (alumno: string, programa: string, equipo: string) => `${alumno} passed the ${programa} evaluation on ${equipo}.`,
  solicito: (alumno: string, programa: string, equipo: string) => `${alumno} requested the ${programa} evaluation on ${equipo}.`,
  anuladoEl: 'Revoked on ',
  certificado: (numero: string) => <>Certificate VM-{numero}</>,
  certificadoNombre: (numero: string) => 'Certificate VM-' + numero,
  yaNoAcredita: (alumno: string, programa: string, equipo: string) => `This certificate of ${alumno} (${programa}, ${equipo}) no longer attests an authorization.`,
  devuelto: 'Returned to the instructor.',
  paso: (n: number) => <>Step {n} of 3. </>,
  esperaTu: (turno: string) => <>Waiting for your {turno === 'jefatura' ? 'validation' : turno === 'instructor' ? 'certification' : 'signature'}</>,
  esperaA: (quien: string) => <>Waiting for {quien}</>,
  desde: ' since ',
  verificar: 'Verify certificate',
  datos: 'Certificate details',
  identificador: 'ID', equipo: 'Equipment', instruccion: 'Training',
  anclado: 'Anchored on Stellar', demo: 'Demo signature', contrato: 'See the anchor contract',
};
const COPY: Record<Lang, typeof es> = { es, en };

export function QueNoAcredita() {
  const t = COPY[useLang()];
  return <details className="v-recibo-historia">
    <summary>{t.queNo}</summary>
    <p>{t.queNoTexto}</p>
  </details>;
}

/** Un paso de la línea de firmas: el nodo y su nombre a la vista; quién firmó, cuándo y la devolución, en una
 * ventana emergente al mover el cursor sobre él, al enfocarlo con teclado o al tocarlo (popover nativo). Se abre con
 * el movimiento y no con la sola presencia del cursor: una hoja que aparece bajo un cursor quieto no abre ninguna ventana. */
function PasoFirma({ recibo, indice, estado, anulado = false, publica = false }: { recibo: Recibo; indice: 0 | 1 | 2; estado: 'firmado' | 'actual' | 'pendiente'; anulado?: boolean; publica?: boolean }) {
  const id = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const ventana = useRef<HTMLDivElement>(null);
  const paso = recibo.pasos[indice];
  const lang = useLang();
  const t = COPY[lang];
  const rolCargo = ROL_CARGO[lang];
  const firmaDe = FIRMA_DE[lang];
  const devoluciones = indice === 1 ? historial(recibo).filter(e => e.rol === 'instructor' && e.devuelta) : [];
  // On Stellar: a step this visit signed links to its own transaction; a step of the seeded history is a demo
  // signature and links to the anchor contract. A step without an anchor says nothing.
  const { ancladas } = useRegistroFirmas();
  const anclada = paso.fecha ? ancladaDe(ancladas, recibo.id, PASOS_CADENA[indice]) : undefined;
  const contrato = EXPLORADOR + 'contract/' + chainConfig().receiptAnchor;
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
  // The window holds the link to the step's transaction: leaving the step toward the window keeps it open.
  const salida = useRef(0);
  const ocultarLuego = () => { window.clearTimeout(salida.current); salida.current = window.setTimeout(ocultar, 300); };
  return <li data-estado={estado} aria-current={estado === 'actual' ? 'step' : undefined}>
    <button ref={boton} type="button" className="m2-paso" popoverTarget={id} aria-describedby={id}
      onClick={ubicar} onFocus={evento => { if (evento.currentTarget.matches(':focus-visible')) mostrar(); }} onBlur={ocultar}
      onPointerMove={evento => { if (evento.pointerType === 'mouse') window.clearTimeout(salida.current); if (evento.pointerType === 'mouse' && !ventana.current?.matches(':popover-open')) mostrar(); }}
      onPointerLeave={evento => { if (evento.pointerType === 'mouse') ocultarLuego(); }}>
      <span className="v-nodo" aria-hidden="true">
        {estado === 'firmado' ? (indice === 2 && !anulado ? <span className="v-cera" /> : <svg viewBox="0 0 20 20"><path d="m5 10.5 3.2 3.2L15 7" /></svg>) : indice + 1}
      </span>
      <span className="v-paso-texto"><strong>{t.pasos[indice]}</strong>
        {/* Un paso firmado ya lo dice su marca: la palabra queda para el lector de pantalla y no se repite a la vista. */}
        {estado === 'firmado' ? <small className="sr-only">{t.firmado}</small> : <small>{estado === 'actual' ? rolCargo[paso.rol] : t.pendiente}</small>}</span>
    </button>
    <div ref={ventana} id={id} popover="auto" role="tooltip" className="m2-ventana"
      onPointerEnter={() => window.clearTimeout(salida.current)}
      onPointerLeave={evento => { if (evento.pointerType === 'mouse') ocultarLuego(); }}>
      <strong>{paso.fecha ? firmaDe[paso.rol].hecha : firmaDe[paso.rol].falta}</strong>
      <span>{rolCargo[paso.rol]} · {nombre(paso.personaId)}</span>
      {paso.fecha && <time dateTime={paso.fecha}>{conHora(paso.fecha, lang)}</time>}
      {anclada ? <a className="m2-anclaje" data-anclaje={anclada.tx ?? ''} href={anclada.tx ? EXPLORADOR + 'tx/' + anclada.tx : contrato} target="_blank" rel="noopener noreferrer">{t.anclado}</a>
        : esSembrado(paso.fecha) ? <span className="m2-firma-demo">{t.demo} · <a className="m2-anclaje" href={contrato} target="_blank" rel="noopener noreferrer">{t.contrato}</a></span> : null}
      {/* El comentario de una devolución es de trabajo: no sale en la verificación pública. */}
      {devoluciones.map((d, k) => <span key={k} className="m2-devuelta">{publica ? t.devueltaPublica : t.devuelta(d.devuelta!.comentario)}</span>)}
    </div>
  </li>;
}

/** Las tres firmas en la línea de pasos de /app (.v-pasos), con el detalle a pedido. */
export function LineaFirmas({ recibo, sellar = false, anulado = false, publica = false }: { recibo: Recibo; sellar?: boolean; anulado?: boolean; publica?: boolean }) {
  const firmados = recibo.pasos.filter(p => p.fecha).length;
  const completo = firmados === 3;
  const t = COPY[useLang()];
  return <figure className="v-pasos m2-linea-firmas" data-paso={completo ? 4 : firmados + 1} data-completo={completo || undefined} data-sellar={sellar || undefined} data-anulado={anulado || undefined}>
    <ol aria-label={t.registro}>
      {([0, 1, 2] as const).map(i => <PasoFirma key={i} recibo={recibo} indice={i} anulado={anulado} publica={publica}
        estado={recibo.pasos[i].fecha ? 'firmado' : i === firmados ? 'actual' : 'pendiente'} />)}
    </ol>
  </figure>;
}

/** Sello de la validación: .v-pasos con solo su leyenda, como en .v-recibo-aporte de /app. */
export function Registro({ sellar = false }: { sellar?: boolean }) {
  const t = COPY[useLang()];
  return <p className="m2-sello" data-sellar={sellar || undefined}><span className="v-cera v-cera-recibo" aria-hidden="true" />{t.validado}</p>;
}

function frase(recibo: Recibo, lang: Lang) {
  const alumno = nombre(recibo.alumnoId);
  const t = COPY[lang];
  const equipo = etiqueta('equipo', recibo.equipo, lang);
  if (recibo.pasos[1].fecha) return t.aprobo(alumno, recibo.programa, equipo);
  return t.solicito(alumno, recibo.programa, equipo);
}

export default function RegistroFirmas({ recibo, sellar = false, publica = false, plegado = false, chainRevoked = false, accion, children }: {
  recibo: Recibo;
  sellar?: boolean;
  /** Bajo la imagen de un certificado validado, el registro va plegado. */
  plegado?: boolean;
  /** En la vista pública de verificación no se enlaza a sí misma. */
  publica?: boolean;
  chainRevoked?: boolean;
  accion?: ReactNode;
  children?: ReactNode;
}) {
  const turno = siguienteRol(recibo);
  const { estado, personaId, lista } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const enManos = enManosDe(recibo, estado);
  const calidad = estado.calidad[recibo.id];
  const anulado = calidad?.estado === 'anulada' ? calidad : null;
  const revoked = Boolean(anulado) || chainRevoked;
  const devuelto = Boolean(recibo.devoluciones?.length) && turno === 'instructor';
  const credential = lista && !publica ? visitCredential(recibo.id) : null;
  const verification = credential ? verifyLink('VM-' + recibo.numero, credential.issuer, credential.index) : '?verificar=' + recibo.id;
  // Mostrar lo que decide: el sello, qué acredita, su estado y una acción; las firmas abajo con detalle a
  // pedido; verificar, datos y «qué no acredita» al pie como acciones de texto.
  const registro = <>
    <div className="v-recibo-aporte">
      {!turno && (anulado ? <p className="m2-sello" data-anulado><span>{t.anuladoEl}<span className="m2-junto">{anulado.fecha ? dia(anulado.fecha, lang) : ''}</span></span></p> : !revoked && <Registro sellar={sellar} />)}
      <p className="v-recibo-etiqueta"><span>{t.certificado(recibo.numero)}</span><Ayuda clave="certificado" /></p>
      <p className="m2-frase">{revoked ? t.yaNoAcredita(nombre(recibo.alumnoId), recibo.programa, etiqueta('equipo', recibo.equipo, lang)) : frase(recibo, lang)}</p>
      {(!chainRevoked || anulado) && <EstadoCalidad recibo={recibo} />}
      {turno && <p className="m2-estado-firma" role="status">
        {devuelto ? t.devuelto : enManos ? <>{t.paso(recibo.pasos.findIndex(p => p.rol === turno) + 1)}{!publica && enManos.personaId === personaId
          ? t.esperaTu(turno) : t.esperaA(nombre(enManos.personaId))}{t.desde}<span className="m2-junto">{dia(enManos.desde, lang)}</span>.</> : null}
      </p>}
    </div>
    <LineaFirmas recibo={recibo} sellar={sellar} anulado={revoked} publica={publica} />
  </>;
  return <article className="v-recibo-columnas m2-certificado" data-anulado={revoked || undefined} data-plegado={plegado || undefined} aria-label={t.certificadoNombre(recibo.numero)}>
    {/* Justo después de la tercera firma el registro se abre una vez, para que el sello se imprima a la vista;
        al volver a abrir el certificado está plegado. */}
    {plegado ? <details className="v-recibo-historia m2-registro-plegado" open={sellar || undefined}><summary>{t.registro}</summary>{registro}</details> : registro}
    {accion}
    {children}
    <footer className="m2-certificado-pie">
      {/* La verificación pública solo muestra certificados con sus tres firmas: antes de eso el enlace no llevaría a nada. */}
      {!publica && recibo.pasos[2].fecha && <a className="mobile-text-action" href={verification}>{t.verificar}</a>}
      <details className="v-recibo-historia">
        <summary>{t.datos}</summary>
        <dl className="mobile-details">
          <dt>{t.identificador}</dt><dd>VM-{recibo.numero}</dd>
          <dt>{t.equipo}</dt><dd>{etiqueta('equipo', recibo.equipo, lang)}</dd>
          {!publica && <><dt>{t.instruccion}</dt><dd>{etiqueta('tema', recibo.tema, lang)}</dd></>}
        </dl>
      </details>
      <QueNoAcredita />
    </footer>
  </article>;
}
