'use client';

// «What's next» (form 6D): after a step this visit signed, the Home of the role that signed says which role
// follows and takes there with its one action, «View as …». It uses the place where the Home already says the
// next step, so it adds no new piece. While a signature of this role waits for the network, the same place
// says so, with since when.
import { CaretRight } from '@phosphor-icons/react';
import { useLang, type Lang } from '@/lib/i18n';
import { queSigue, type PasoCadena } from '@/lib/lab/v2/anclajes';
import type { Rol } from '@/lib/lab/three-step';
import { NOMBRE_ROL, useMaqueta } from '../useMaqueta';
import { useRegistroFirmas } from './firmas';

const horaMaqueta = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang === 'es' ? 'es-CL' : 'en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' }).format(new Date(iso));
const horaReal = (ms: number, lang: Lang) => new Intl.DateTimeFormat(lang === 'es' ? 'es-CL' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(ms));

const es = {
  frase: { request: 'Qué sigue: el instructor acepta tu pedido y lo certifica.', certify: 'Qué sigue: la jefatura valida el certificado.', validate: 'Qué sigue: la revisión de calidad del certificado.' } as Record<PasoCadena, string>,
  porque: { request: (h: string) => `Tu pedido quedó firmado y anclado en Stellar a las ${h}.`, certify: (h: string) => `Tu certificación quedó firmada y anclada en Stellar a las ${h}.`, validate: (h: string) => `Tu validación quedó firmada y anclada en Stellar a las ${h}.` } as Record<PasoCadena, (h: string) => string>,
  verComo: (rol: string) => 'Ver como ' + rol,
  espera: (h: string) => `Tu firma espera que la red de pruebas de Stellar la confirme, desde las ${h}.`,
  esperaPorque: 'Puedes seguir en la app: el paso avanza cuando llegue la confirmación.',
};
const en: typeof es = {
  frase: { request: 'What’s next: the instructor accepts your request and certifies it.', certify: 'What’s next: the supervisor validates the certificate.', validate: 'What’s next: the quality review of the certificate.' },
  porque: { request: (h: string) => `Your request was signed and anchored on Stellar at ${h}.`, certify: (h: string) => `Your certification was signed and anchored on Stellar at ${h}.`, validate: (h: string) => `Your validation was signed and anchored on Stellar at ${h}.` },
  verComo: (rol: string) => 'View as ' + rol,
  espera: (h: string) => `Your signature is waiting for the Stellar testnet to confirm it, since ${h}.`,
  esperaPorque: 'You can keep using the app: the step moves on when the confirmation arrives.',
};
const COPY: Record<Lang, typeof es> = { es, en };

/** What the Home of `rol` says in place of its next step, or null to leave the Home as it is. */
export function useQueSigue(rol: Rol | null) {
  const { estado } = useMaqueta();
  const { enCurso, ancladas } = useRegistroFirmas();
  if (!rol) return null;
  const espera = enCurso.filter(e => e.rol === rol).at(-1);
  if (espera) return { tipo: 'espera' as const, desde: espera.desde };
  const sigue = queSigue(estado, ancladas, rol);
  return sigue ? { tipo: 'sigue' as const, ...sigue } : null;
}

/** `soloAccion`: inside the «all up to date» moment, which already says who has the request, only the action. */
export default function QueSigue({ dato, soloAccion = false }: { dato: NonNullable<ReturnType<typeof useQueSigue>>; soloAccion?: boolean }) {
  const { cambiarRol } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  if (soloAccion && dato.tipo === 'sigue') return <button type="button" className="mobile-action v-accion" onClick={() => cambiarRol(dato.rol)}>
    {t.verComo(NOMBRE_ROL[lang][dato.rol])}<CaretRight aria-hidden="true" size={18} />
  </button>;
  if (dato.tipo === 'espera') return <>
    <p className="m2-camino-frase" data-que-sigue="espera">{t.espera(horaReal(dato.desde, lang))}</p>
    <p className="m2-nota m2-camino-porque">{t.esperaPorque}</p>
  </>;
  return <>
    <p className="m2-camino-frase" data-que-sigue={dato.rol}>{t.frase[dato.paso]}</p>
    <p className="m2-nota m2-camino-porque">{t.porque[dato.paso](horaMaqueta(dato.at, lang))}</p>
    <button type="button" className="mobile-action v-accion" onClick={() => cambiarRol(dato.rol)}>
      {t.verComo(NOMBRE_ROL[lang][dato.rol])}<CaretRight aria-hidden="true" size={18} />
    </button>
  </>;
}
