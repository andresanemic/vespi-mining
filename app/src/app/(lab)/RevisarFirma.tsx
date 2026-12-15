'use client';

// «Revisar antes de firmar»: la consecuencia de la firma en palabras, no el formulario otra vez.
// Portado de src/app/app/Consecuencia.tsx (qué firmas, «Sobre esta firma» plegado, quién la verá), sin la
// fila de red. Tabla con etiqueta de fila: .
// El botón pasa a anillo mientras corre la firma y no muestra éxito antes de tiempo (botón de firma con
// anillo de V1/ReciboTresPasos.tsx, .v-anillo de shell.css).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import type { PasoCadena } from '@/lib/lab/v2/anclajes';
import type { Rol } from '@/lib/lab/three-step';
import { ABEJAS } from './arte';
import AvisoDemo from './comun/AvisoDemo';
import FirmaPasskey, { sePuedeCerrar } from './comun/FirmaPasskey';
import type { Fase } from './comun/firmas';
import Hoja from './Hoja';
import { personaDeRol, useMaqueta, type AccionSinActor } from './useMaqueta';
import type { Accion } from '@/lib/lab/v2/estado';

export type DatoFirma = { etiqueta: string; valor: ReactNode };

const es = {
  titulo: 'Revisar antes de firmar', boton: 'Firmar', queFirmas: 'Qué firmas', queda: 'Lo que queda firmado', sobre: 'Sobre esta firma',
  revisado: 'Lo que firmas será revisado.', firmando: 'Firmando', registrada: 'Firma registrada', cancelar: 'Cancelar',
};
const en: typeof es = {
  titulo: 'Review before signing', boton: 'Sign', queFirmas: 'What you sign', queda: 'What stays signed', sobre: 'About this signature',
  revisado: 'What you sign will be reviewed.', firmando: 'Signing', registrada: 'Signature recorded', cancelar: 'Cancel',
};
const COPY: Record<Lang, typeof es> = { es, en };

/** A step signed with the role's passkey and anchored on Stellar: the action it applies once the network confirms. */
export type Anclaje = { rol: Rol; paso: PasoCadena; accion: AccionSinActor };

export default function RevisarFirma({ titulo: tituloDado, frase, datos, sobre, quienVe, boton: botonDado, onConfirmar, onCerrar, extra, anclaje }: {
  titulo?: string;
  frase: string;
  datos: DatoFirma[];
  sobre: string;
  quienVe: string;
  boton?: string;
  /** Devuelve true si la firma quedó registrada. */
  onConfirmar?: () => boolean;
  onCerrar: () => void;
  extra?: ReactNode;
  /** With it, the button signs with the passkey and the step advances only when the anchor confirms. */
  anclaje?: Anclaje;
}) {
  const { setFirmando } = useMaqueta();
  const t = COPY[useLang()];
  const titulo = tituloDado ?? t.titulo;
  const boton = botonDado ?? t.boton;
  const [fase, setFase] = useState<'revision' | 'firmando' | 'hecha'>('revision');
  const enCurso = useRef(false);
  const hecha = useRef(false);
  const temporizador = useRef<number>(0);
  // La hoja se cierra con la versión más reciente de onCerrar, que ya ve el estado después de la firma.
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; }, [onCerrar]);
  useEffect(() => () => { window.clearTimeout(temporizador.current); setFirmando(false); }, [setFirmando]);
  // The passkey signature: busy while the passkey or the account is being made, closable while the network confirms.
  const fasePasskey = useRef<Fase>('lista');
  const alFase = useCallback((nueva: Fase) => {
    fasePasskey.current = nueva;
    setFirmando(nueva === 'cuenta' || nueva === 'crear' || nueva === 'desplegar' || nueva === 'firmar');
  }, [setFirmando]);
  const alAnclar = useCallback(() => {
    hecha.current = true;
    setFase('hecha');
    temporizador.current = window.setTimeout(() => cerrar.current(), 700);
  }, []);

  function firmar() {
    if (enCurso.current) return;
    enCurso.current = true;
    setFase('firmando');
    setFirmando(true);
    // La firma tarda un momento, como en /app: el botón queda inactivo y en anillo mientras corre.
    temporizador.current = window.setTimeout(() => {
      const ok = onConfirmar?.();
      setFirmando(false);
      if (!ok) { enCurso.current = false; setFase('revision'); return; }
      hecha.current = true;
      setFase('hecha');
      temporizador.current = window.setTimeout(() => cerrar.current(), 700);
    }, 900);
  }

  // Mientras corre la firma, la hoja no se deja cerrar: ni se anima ni se oculta.
  return <Hoja titulo={titulo} animar onCerrar={onCerrar}
    puedeCerrar={() => anclaje ? sePuedeCerrar(fasePasskey.current) : !enCurso.current || hecha.current}>
    <AvisoDemo />
    <div className="m2-firma-cabeza">
      {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts): «antes de firmar» */}
      <img src={ABEJAS.firma} alt="" width={64} height={64} decoding="async" />
      <div className="m2-consecuencia">
        <p className="m2-firma-rotulo" id="m2-que-firmas">{t.queFirmas}</p>
        <blockquote aria-labelledby="m2-que-firmas">{frase}</blockquote>
      </div>
    </div>
    <dl className="m2-firma-datos" aria-label={t.queda}>
      {datos.map(({ etiqueta, valor }) => <div key={etiqueta}><dt>{etiqueta}</dt><dd>{valor}</dd></div>)}
    </dl>
    <details className="v-consecuencia-ayuda m2-sobre"><summary>{t.sobre}</summary><p>{sobre}</p></details>
    <p className="m2-nota">{quienVe}</p>
    {/* «No puede, sino que será»: se avisa en cada firma. */}
    <p className="m2-aviso-revision">{t.revisado}</p>
    {extra}
    {anclaje ? <FirmaPasskey rol={anclaje.rol} paso={anclaje.paso} boton={boton} onFase={alFase} onAnclado={alAnclar}
      accion={{ ...anclaje.accion, actor: { rol: anclaje.rol, personaId: personaDeRol[anclaje.rol] } } as Accion} /> : <>
    <p className="sr-only" role="status">{fase === 'firmando' ? t.firmando : fase === 'hecha' ? t.registrada : ''}</p>
    <div className="m2-acciones">
      <button type="button" className="mobile-action m2-boton-firma" data-revisar-firma disabled={fase !== 'revision'}
        aria-busy={fase === 'firmando' || undefined} onClick={firmar}>
        {fase === 'firmando' ? t.firmando : fase === 'hecha' ? t.registrada : boton}
      </button>
      <button type="button" className="mobile-text-action" data-cerrar-hoja disabled={fase === 'firmando'}>{t.cancelar}</button>
    </div></>}
  </Hoja>;
}
