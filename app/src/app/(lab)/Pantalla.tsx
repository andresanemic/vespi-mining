'use client';

// Elige la pantalla según rol y sección, y la hoja según ?detalle=. Una sección desconocida vuelve al
// Inicio del rol.
import { useEffect, type ReactNode } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import { pedidoAbierto, buscarCertificado } from '@/lib/lab/v2/estado';
import HojaCertificado from './comun/HojaCertificado';
import SolicitarEvaluacion from './comun/SolicitarEvaluacion';
import TarjetaPersona from './comun/TarjetaPersona';
import Hoja from './Hoja';
import Necesidades from './Necesidades';
import VisorMaterial from './VisorMaterial';
import OperadorInicio from './operador/Inicio';
import OperadorInstruccion from './operador/Instruccion';
import OperadorAutorizaciones from './operador/Autorizaciones';
import ProbarSinMostrar from './operador/ProbarSinMostrar';
import OperadorPerfil from './operador/Perfil';
import { Anuncios, Escucha } from './operador/Mas';
import FichaPersona from './FichaPersona';
import InstructorInicio from './instructor/Inicio';
import InstructorAlumnos from './instructor/Alumnos';
import FichaAlumno from './instructor/FichaAlumno';
import InstructorDocumentos from './instructor/Documentos';
import InstructorPerfil from './instructor/Perfil';
import { AnunciosConPublicar, Mensajes, Observaciones } from './instructor/Mas';
import ContractorHome from './contratista/Inicio';
import Crew from './contratista/Dotacion';
import PrincipalHome from './mandante/Inicio';
import Payments from './mandante/Pagos';
import JefaturaInicio from './jefatura/Inicio';
import JefaturaValidar, { HojaValidar } from './jefatura/Validar';
import JefaturaEquipo from './jefatura/Equipo';
import { puedeAbrir } from '@/lib/lab/v2/permisos';
import Bienvenida from './comun/Bienvenida';
import { HojaRevision } from './comun/RevisionCalidad';
import { useMaqueta } from './useMaqueta';

function PerfilJefatura() {
  const { personaId } = useMaqueta();
  return <><TarjetaPersona personaId={personaId} /><FichaPersona personaId={personaId} /></>;
}

const COPY: Record<Lang, { sinAcceso: string; sinAccesoTexto: string; documento: string }> = {
  es: { sinAcceso: 'Sin acceso', sinAccesoTexto: 'No tienes acceso a este registro.', documento: 'Documento' },
  en: { sinAcceso: 'No access', sinAccesoTexto: 'You do not have access to this record.', documento: 'Document' },
};

export function HojaDetalle() {
  const { estado, rol, personaId, seccion, detalle, abrir, aMano } = useMaqueta();
  const t = COPY[useLang()];
  if (!detalle || !rol) return null;
  const cerrar = () => abrir(null);
  const corte = detalle.indexOf(':');
  const tipo = corte < 0 ? detalle : detalle.slice(0, corte);
  const id = corte < 0 ? '' : detalle.slice(corte + 1);
  // Lo que se abre por URL pasa por los mismos permisos que las listas: un identificador ajeno no muestra
  // el registro. La verificación pública de un certificado es otra vista y sigue abierta.
  const actor = { rol, personaId };
  const sinAcceso = <Hoja titulo={t.sinAcceso} animar={aMano} onCerrar={cerrar}><p>{t.sinAccesoTexto}</p></Hoja>;
  if (tipo === 'proof') {
    if (rol !== 'operador' || seccion !== 'autorizaciones' || !puedeAbrir(actor, 'certificado', id, estado)) return sinAcceso;
    const receipt = buscarCertificado(estado, id);
    return receipt ? <ProbarSinMostrar key={id} receipt={receipt} onClose={cerrar} /> : sinAcceso;
  }
  if ((tipo === 'certificado' || tipo === 'sellado' || tipo === 'renovar') && id && !puedeAbrir(actor, 'certificado', id, estado)) return sinAcceso;
  if ((tipo === 'validar' || tipo === 'revisar') && id && !puedeAbrir(actor, 'validar', id, estado)) return sinAcceso;
  if (tipo === 'alumno' && id && !puedeAbrir(actor, 'alumno', id, estado)) return sinAcceso;
  if (tipo === 'documento' && id && !puedeAbrir(actor, 'documento', id, estado)) return sinAcceso;
  if (tipo === 'solicitar') return <SolicitarEvaluacion onCerrar={cerrar} />;
  if (tipo === 'renovar' && id) {
    const anterior = buscarCertificado(estado, id);
    const abierto = anterior && pedidoAbierto(estado, personaId, anterior.programa, anterior.equipo);
    return abierto ? <HojaCertificado id={abierto.recibo.id} onCerrar={cerrar} /> : <SolicitarEvaluacion renovar={id} onCerrar={cerrar} />;
  }
  if (tipo === 'certificado' && id) return <HojaCertificado id={id} onCerrar={cerrar} />;
  if (tipo === 'sellado' && id) return <HojaCertificado id={id} sellar onCerrar={cerrar} />;
  if (tipo === 'validar' && id && rol === 'jefatura') return <HojaValidar key={id} id={id} onCerrar={cerrar} />;
  if (tipo === 'revisar' && id && rol === 'jefatura') return <HojaRevision key={id} id={id} onCerrar={cerrar} />;
  if (tipo === 'alumno' && id && rol === 'instructor') return <FichaAlumno key={id} alumnoId={id} onCerrar={cerrar} />;
  if (tipo === 'documento' && id) {
    const material = estado.materiales.find(m => m.id === id);
    return material ? <Hoja titulo={t.documento} ancho="amplio" animar={aMano} onCerrar={cerrar}><VisorMaterial material={material} /></Hoja> : null;
  }
  return null;
}

export default function Pantalla() {
  const { rol, viewRole, seccion, detalle } = useMaqueta();
  useEffect(() => {
    if (detalle === 'documentos') document.getElementById('documentos')?.scrollIntoView({ block: 'start' });
  }, [detalle]);
  if (viewRole === 'contratista') return seccion === 'dotacion' ? <Crew /> : <ContractorHome />;
  if (viewRole === 'mandante') return seccion === 'pagos' ? <Payments /> : <PrincipalHome />;
  const comunes: Record<string, () => ReactNode> = {
    necesidades: () => <Necesidades />,
    anuncios: () => <Anuncios />,
  };
  const pantallas: Record<string, Record<string, () => ReactNode>> = {
    operador: {
      inicio: () => <OperadorInicio />,
      instruccion: () => <OperadorInstruccion />,
      autorizaciones: () => <OperadorAutorizaciones />,
      perfil: () => <OperadorPerfil />,
      mensajes: () => <Escucha />,
      ...comunes,
    },
    instructor: {
      inicio: () => <InstructorInicio />,
      alumnos: () => <InstructorAlumnos />,
      documentos: () => <InstructorDocumentos />,
      perfil: () => <InstructorPerfil />,
      mensajes: () => <Mensajes />,
      observaciones: () => <Observaciones />,
      ...comunes,
      anuncios: () => <AnunciosConPublicar />,
    },
    jefatura: {
      inicio: () => <JefaturaInicio />,
      validar: () => <JefaturaValidar />,
      equipo: () => <JefaturaEquipo />,
      perfil: () => <PerfilJefatura />,
      ...comunes,
      anuncios: () => <AnunciosConPublicar />,
    },
  };
  if (!rol) return null;
  const enInicio = !pantallas[rol][seccion] || seccion === 'inicio';
  const pantalla = pantallas[rol][seccion] ?? pantallas[rol].inicio;
  return <>{enInicio && <Bienvenida />}{pantalla()}</>;
}
