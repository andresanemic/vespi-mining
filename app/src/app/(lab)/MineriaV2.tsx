'use client';

// Raíz de la maqueta: proveedor de avisos de /app, estado y URL, y la pantalla que corresponde al rol.
import { Certificate, ClipboardText, FileText, HardHat, House, SealCheck, UserCircle, UsersThree, Wallet } from '@phosphor-icons/react';
import { useEffect, type ReactNode } from 'react';
import FeedbackProvider from '@/app/app/shell/Feedback';
import { InitialLangProvider, useLang, type Lang } from '@/lib/i18n';
import { viewRoleFromUrl, type ViewRole } from '@/lib/lab/v2/roles-vista';
import { PaymentProvider } from './payment/usePayment';
import Beneficios from './comun/Beneficios';
import { reconciliar } from './comun/firmas';
import Guia from './comun/Guia';
import { HojaSenales } from './comun/Senal';
import Ingreso from './Ingreso';
import Marco, { type Pestana } from './Marco';
import Pantalla, { HojaDetalle } from './Pantalla';
import Verificar from './Verificar';
import { ProveedorMaqueta, useEstadoMaqueta, useMaqueta } from './useMaqueta';

export const pestanasDe: Record<ViewRole, Pestana[]> = {
  operador: [
    { id: 'inicio', etiqueta: 'Inicio', icono: House },
    { id: 'instruccion', etiqueta: 'Instrucción', icono: HardHat },
    { id: 'autorizaciones', etiqueta: 'Autorizaciones', corta: 'Permisos', icono: Certificate },
    { id: 'perfil', etiqueta: 'Perfil', icono: UserCircle },
  ],
  instructor: [
    { id: 'inicio', etiqueta: 'Inicio', icono: House },
    { id: 'alumnos', etiqueta: 'Alumnos', icono: UsersThree },
    { id: 'documentos', etiqueta: 'Documentos', icono: FileText },
    { id: 'perfil', etiqueta: 'Perfil', icono: UserCircle },
  ],
  contratista: [
    { id: 'inicio', etiqueta: 'Inicio', icono: House },
    { id: 'dotacion', etiqueta: 'Dotación', icono: UsersThree },
  ],
  mandante: [
    { id: 'inicio', etiqueta: 'Inicio', icono: House },
    { id: 'pagos', etiqueta: 'Pagos', icono: Wallet },
  ],
  jefatura: [
    { id: 'inicio', etiqueta: 'Inicio', icono: House },
    { id: 'validar', etiqueta: 'Validar', icono: SealCheck },
    { id: 'equipo', etiqueta: 'Equipo', icono: ClipboardText },
    { id: 'perfil', etiqueta: 'Perfil', icono: UserCircle },
  ],
};

// The English labels of the tabs, by section; «Permissions» is the short label of Authorizations on the phone.
const pestanasEn: Record<string, { etiqueta: string; corta?: string }> = {
  inicio: { etiqueta: 'Home' }, instruccion: { etiqueta: 'Training' }, autorizaciones: { etiqueta: 'Authorizations', corta: 'Permissions' },
  perfil: { etiqueta: 'Profile' }, alumnos: { etiqueta: 'Trainees' }, documentos: { etiqueta: 'Documents' },
  validar: { etiqueta: 'Validate' }, equipo: { etiqueta: 'Team' }, dotacion: { etiqueta: 'Crew' }, pagos: { etiqueta: 'Payments' },
};
const pestanasIngles: Record<ViewRole, Pestana[]> = Object.fromEntries(Object.entries(pestanasDe)
  .map(([rol, lista]) => [rol, lista.map(p => ({ ...p, ...pestanasEn[p.id] }))])) as Record<ViewRole, Pestana[]>;

function Contenido() {
  const { rol, viewRole, seccion, detalle, verificar, abrir } = useMaqueta();
  const lang = useLang();
  if (verificar) return <Verificar id={verificar} />;
  if (!viewRole) return <Ingreso />;
  const pestanas = (lang === 'es' ? pestanasDe : pestanasIngles)[viewRole];
  const activa = pestanas.some(p => p.id === seccion) ? seccion : '';
  let hoja: ReactNode = null;
  if (!rol) hoja = null;
  else if (detalle === 'guia') hoja = <Guia onCerrar={() => abrir(null)} />;
  else if (detalle === 'beneficios') hoja = <Beneficios onCerrar={() => abrir(null)} />;
  else if (detalle === 'senales') hoja = <HojaSenales onCerrar={() => abrir(null)} />;
  else hoja = <HojaDetalle />;
  return <Marco pestanas={pestanas} activa={activa}>
    <Pantalla />
    {hoja}
  </Marco>;
}

export default function MineriaV2({ inicial, lang }: { inicial: { rol: string | null; seccion: string; detalle: string | null; verificar: string | null }; lang: Lang }) {
  return <InitialLangProvider value={lang}><ConAvisos inicial={inicial} /></InitialLangProvider>;
}

// The notices speak the visitor's language: the provider reads it below the initial-language context.
function ConAvisos({ inicial }: { inicial: { rol: string | null; seccion: string; detalle: string | null; verificar: string | null } }) {
  return <FeedbackProvider lang={useLang()} scope="mineria">
    <Raiz inicial={inicial} />
  </FeedbackProvider>;
}

function Raiz({ inicial }: { inicial: { rol: string | null; seccion: string; detalle: string | null; verificar: string | null } }) {
  const maqueta = useEstadoMaqueta({ ...inicial, rol: viewRoleFromUrl(inicial.rol) });
  // A signature that was waiting for the network when the tab reloaded is read from the chain.
  useEffect(() => { void reconciliar(); }, []);
  return <ProveedorMaqueta value={maqueta}><PaymentProvider><Contenido /></PaymentProvider></ProveedorMaqueta>;
}
