'use client';

// The signing part of «Review before signing» for a step anchored on Stellar: the button and the line that
// says where the signature is. The form of the sheet does not change; what changes is what is behind the
// button and the states of the spec («Firma de un paso»): first time, the faucet did not answer, waiting for
// the passkey, tap to continue, passkey cancelled, waiting for the network (since when), anchored, the
// network did not confirm, the browser has no passkeys (with its way: the demo link to open on a phone).
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import type { Accion } from '@/lib/lab/v2/estado';
import { claveDe, preverPaso, type PasoCadena } from '@/lib/lab/v2/anclajes';
import type { Rol } from '@/lib/lab/three-step';
import { useMaqueta, useReiniciar } from '../useMaqueta';
import { firmarPaso, reconciliar, reiniciarVisita, tieneLlave, useFirma, useRegistroFirmas, type EstadoFirma, type Fase, type Problema } from './firmas';

const hora = (ms: number, lang: Lang) => new Intl.DateTimeFormat(lang === 'es' ? 'es-CL' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

const es = {
  primeraVez: 'La primera vez se crea tu llave de acceso: un toque para crearla y otro para firmar.',
  cuenta: 'Preparando la cuenta de pruebas que paga las firmas de esta visita.',
  crear: 'Crea tu llave de acceso en la ventana de tu dispositivo.',
  desplegar: 'Tu llave de acceso está lista. Estamos creando tu cuenta en la red de pruebas de Stellar.',
  continuar: 'Tu cuenta está lista. Toca para firmar con tu llave de acceso.',
  firmar: 'Confirma la firma con tu llave de acceso.',
  red: (desde: string) => `Firma enviada. Esperando que la red de pruebas de Stellar la confirme, desde las ${desde}. Puedes cerrar esta hoja: la firma sigue.`,
  anclado: 'Firmado y anclado en Stellar.',
  problemas: {
    'sin-passkeys': 'Este navegador no admite llaves de acceso. Abre la demo en tu teléfono:',
    grifo: 'La red de pruebas no entregó los fondos de prueba que pagan la firma. El paso sigue sin firmar: vuelve a intentarlo.',
    lectura: 'No se pudo leer la red de pruebas de Stellar. El paso sigue sin firmar: revisa tu conexión y vuelve a intentarlo.',
    cancelada: 'No se usó la llave de acceso. El paso sigue sin firmar: puedes firmar cuando quieras.',
    despliegue: 'Tu cuenta no apareció en la red. El paso sigue sin firmar: vuelve a intentarlo y se creará una nueva.',
    'no-confirmo': 'La red no confirmó la firma en 60 segundos. El paso sigue abierto: vuelve a firmar. Si la firma llega después, el registro la mostrará.',
    rechazada: 'La red rechazó la firma. El paso sigue sin firmar: vuelve a intentarlo.',
    'red-cortada': 'La firma salió, pero se cortó la conexión antes de confirmarla. No hace falta firmar de nuevo: compruébala cuando vuelva la conexión.',
    aplicar: 'La firma quedó anclada, pero el paso ya no estaba disponible en este recorrido.',
    'registry-busy': 'El registro se está actualizando. Intenta en un momento.',
    'registry-mismatch': 'El registro en Stellar difiere del de esta visita. Para continuar, reinicia el recorrido.',
  } satisfies Record<Problema, string>,
  reintentar: 'Volver a intentar', comprobar: 'Comprobar de nuevo', conLlave: 'Firmar con tu llave de acceso',
  firmando: 'Firmando', esperando: 'Esperando la red', registrada: 'Firma registrada', cancelar: 'Cancelar',
  restart: 'Reiniciar recorrido', confirmRestart: 'Confirma el reinicio. Se abre una visita nueva y las firmas ancladas siguen en Stellar.',
  seeded: 'Este certificado de demostración se firmó sin emitir una credencial.',
  offCatalog: 'La firma quedó anclada. El equipo no está en el catálogo y no se emitió una credencial.',
};
const en: typeof es = {
  primeraVez: 'The first time, your passkey is created: one tap to create it and one to sign.',
  cuenta: 'Preparing the test account that pays for this visit’s signatures.',
  crear: 'Create your passkey in your device’s window.',
  desplegar: 'Your passkey is ready. We are creating your account on the Stellar testnet.',
  continuar: 'Your account is ready. Tap to sign with your passkey.',
  firmar: 'Confirm the signature with your passkey.',
  red: (desde: string) => `Signature sent. Waiting for the Stellar testnet to confirm it, since ${desde}. You can close this sheet: the signature goes on.`,
  anclado: 'Signed and anchored on Stellar.',
  problemas: {
    'sin-passkeys': 'This browser does not support passkeys. Open the demo on your phone:',
    grifo: 'The testnet did not deliver the test funds that pay for the signature. The step is still unsigned: try again.',
    lectura: 'The Stellar testnet could not be read. The step is still unsigned: check your connection and try again.',
    cancelada: 'The passkey was not used. The step is still unsigned: you can sign whenever you want.',
    despliegue: 'Your account did not appear on the network. The step is still unsigned: try again and a new one will be created.',
    'no-confirmo': 'The network did not confirm the signature within 60 seconds. The step is open again: sign again. If the signature lands later, the record will show it.',
    rechazada: 'The network refused the signature. The step is still unsigned: try again.',
    'red-cortada': 'The signature left, but the connection dropped before it was confirmed. No need to sign again: check it when the connection is back.',
    aplicar: 'The signature is anchored, but the step was no longer available in this tour.',
    'registry-busy': 'The registry is being updated. Try again in a moment.',
    'registry-mismatch': 'The registry on Stellar differs from this visit’s record. Restart the tour to continue.',
  },
  reintentar: 'Try again', comprobar: 'Check again', conLlave: 'Sign with your passkey',
  firmando: 'Signing', esperando: 'Waiting for the network', registrada: 'Signature recorded', cancelar: 'Cancel',
  restart: 'Restart the tour', confirmRestart: 'Confirm the restart. A new visit opens and anchored signatures stay on Stellar.',
  seeded: 'This demo certificate was signed without issuing a credential.',
  offCatalog: 'The signature was anchored. The equipment is outside the catalog, so no credential was issued.',
};
const COPY: Record<Lang, typeof es> = { es, en };

const OCUPADA: Fase[] = ['cuenta', 'crear', 'desplegar', 'firmar', 'red'];
const REINTENTO: Problema[] = ['grifo', 'lectura', 'despliegue', 'no-confirmo', 'rechazada', 'registry-busy'];

/** Whether the sheet can be closed: not while the passkey or the account is being made; yes while the network confirms. */
export const sePuedeCerrar = (fase: Fase) => fase === 'lista' || fase === 'continuar' || fase === 'red' || fase === 'anclado';

export default function FirmaPasskey({ rol, paso, accion, boton, onFase, onAnclado }: {
  rol: Rol;
  paso: PasoCadena;
  /** The mock's action the signature applies once anchored, with its actor. */
  accion: Accion;
  boton: string;
  onFase: (fase: Fase) => void;
  onAnclado: () => void;
}) {
  const { estado } = useMaqueta();
  // What this sheet signs is fixed when it opens: the certification and its date, before anything changes.
  const [previsto] = useState(() => preverPaso(estado, accion, paso));
  const clave = 'certificationId' in previsto ? claveDe(previsto.certificationId, paso) : null;
  const firma = useFirma(clave);
  useRegistroFirmas();
  const conLlave = useSyncExternalStore(() => () => {}, () => tieneLlave(rol), () => true);
  const avisado = useRef<Fase | null>(null);
  useEffect(() => {
    if (avisado.current === firma.fase) return;
    avisado.current = firma.fase;
    onFase(firma.fase);
    if (firma.fase === 'anclado') onAnclado();
  }, [firma.fase, onFase, onAnclado]);

  function tocar() {
    if (!('certificationId' in previsto)) return;
    if (firma.problema === 'red-cortada') { void reconciliar(); return; }
    void firmarPaso({ rol, paso, accion, previsto });
  }

  return <SignatureControls firma={firma} boton={boton} onSign={tocar} enabled={Boolean(clave)} firstTime={!conLlave} />;
}

export function SignatureControls({ firma, boton, onSign, enabled = true, firstTime = false }: {
  firma: EstadoFirma; boton: string; onSign: () => void; enabled?: boolean; firstTime?: boolean;
}) {
  const lang = useLang();
  const t = COPY[lang];
  const { ir, abrir } = useMaqueta();
  const reset = useReiniciar();
  const [confirmRestart, setConfirmRestart] = useState(false);
  const aviso = useRef<HTMLDivElement>(null);
  useEffect(() => { if (firma.problema) aviso.current?.scrollIntoView({ block: 'nearest' }); }, [firma.problema]);
  const restart = firma.problema === 'registry-mismatch';
  const ocupada = OCUPADA.includes(firma.fase);
  const etiqueta = firma.fase === 'anclado' ? t.registrada : firma.fase === 'red' ? t.esperando : ocupada ? t.firmando
    : firma.fase === 'continuar' ? t.conLlave : firma.problema === 'red-cortada' ? t.comprobar
    : restart ? t.restart : firma.problema && REINTENTO.includes(firma.problema) ? t.reintentar : boton;
  const linea = firma.fase === 'red' ? t.red(hora(firma.desde ?? 0, lang))
    : firma.fase === 'lista' ? (!firma.problema && firstTime ? t.primeraVez : '')
    : firma.fase === 'anclado' ? t.anclado : t[firma.fase];
  const enlace = typeof window === 'undefined' ? '' : window.location.origin + '/';

  return <>
    {linea && <p className="m2-firma-fase" data-fase={firma.fase} role="status">{linea}</p>}
    {firma.problema && <p className="m2-firma-problema" data-problema={firma.problema} role="alert">
      {confirmRestart && restart ? t.confirmRestart : t.problemas[firma.problema]}
      {firma.problema === 'sin-passkeys' && <> <a href={enlace} className="m2-junto">{enlace}</a></>}
    </p>}
    <div className="m2-acciones" ref={aviso}>
      <button type="button" className="mobile-action m2-boton-firma" data-revisar-firma data-fase={firma.fase}
        disabled={ocupada || firma.fase === 'anclado' || !enabled} aria-busy={ocupada || undefined} onClick={async () => {
          if (!restart) { onSign(); return; }
          if (!confirmRestart) { setConfirmRestart(true); return; }
          await reiniciarVisita();
          reset();
          abrir(null);
          ir('inicio');
        }}>
        {etiqueta}
      </button>
      <button type="button" className="mobile-text-action" data-cerrar-hoja disabled={!sePuedeCerrar(firma.fase)}>{t.cancelar}</button>
    </div>
  </>;
}

export function ValidationResult({ result }: { result?: EstadoFirma['result'] }) {
  const t = COPY[useLang()];
  if (result !== 'seeded' && result !== 'off-catalog') return null;
  return <p className="m2-nota" role="status">{result === 'seeded' ? t.seeded : t.offCatalog}</p>;
}
