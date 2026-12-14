'use client';

// Raíz de la maqueta: proveedor de avisos de /app, estado y URL, y la pantalla que corresponde al rol.
import { Certificate, ClipboardText, FileText, HardHat, House, SealCheck, UserCircle, UsersThree } from '@phosphor-icons/react';
import { type ReactNode } from 'react';
import FeedbackProvider from '@/app/app/shell/Feedback';
import { rolDesdeURL } from '@/lib/lab/v2/estado';
import type { Rol } from '@/lib/lab/three-step';
import Beneficios from './comun/Beneficios';
import Guia from './comun/Guia';
import { HojaSenales } from './comun/Senal';
import Ingreso from './Ingreso';
import Marco, { type Pestana } from './Marco';
import Pantalla, { HojaDetalle } from './Pantalla';
import Verificar from './Verificar';
import { ProveedorMaqueta, useEstadoMaqueta, useMaqueta } from './useMaqueta';

export const pestanasDe: Record<Rol, Pestana[]> = {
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
  jefatura: [
    { id: 'inicio', etiqueta: 'Inicio', icono: House },
    { id: 'validar', etiqueta: 'Validar', icono: SealCheck },
    { id: 'equipo', etiqueta: 'Equipo', icono: ClipboardText },
    { id: 'perfil', etiqueta: 'Perfil', icono: UserCircle },
  ],
};

function Contenido() {
  const { rol, seccion, detalle, verificar, abrir } = useMaqueta();
  if (verificar) return <Verificar id={verificar} />;
  if (!rol) return <Ingreso />;
  const pestanas = pestanasDe[rol];
  const activa = pestanas.some(p => p.id === seccion) ? seccion : '';
  let hoja: ReactNode = null;
  if (detalle === 'guia') hoja = <Guia onCerrar={() => abrir(null)} />;
  else if (detalle === 'beneficios') hoja = <Beneficios onCerrar={() => abrir(null)} />;
  else if (detalle === 'senales') hoja = <HojaSenales onCerrar={() => abrir(null)} />;
  else hoja = <HojaDetalle />;
  return <Marco pestanas={pestanas} activa={activa}>
    <Pantalla />
    {hoja}
  </Marco>;
}

export default function MineriaV2({ inicial }: { inicial: { rol: string | null; seccion: string; detalle: string | null; verificar: string | null } }) {
  return <FeedbackProvider lang="es" scope="mineria">
    <Raiz inicial={inicial} />
  </FeedbackProvider>;
}

function Raiz({ inicial }: { inicial: { rol: string | null; seccion: string; detalle: string | null; verificar: string | null } }) {
  const maqueta = useEstadoMaqueta({ ...inicial, rol: rolDesdeURL(inicial.rol) });
  return <ProveedorMaqueta value={maqueta}><Contenido /></ProveedorMaqueta>;
}
