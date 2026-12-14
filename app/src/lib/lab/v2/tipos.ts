import type { Persona, Recibo, Rol } from '../three-step';
import type { Solicitud } from '../solicitud';

export type Destino = { tipo: 'grupo'; grupo: Persona['grupo']; area: Persona['area'] }
  | { tipo: 'area'; area: Persona['area'] } | { tipo: 'todos' };
export type Material = {
  id: string;
  titulo: string;
  formatos: { pdf?: string; docx?: string; vistaPrevia?: string };
  subido?: { nombre: string; bytes: number; formato: 'pdf' | 'docx' };
  destino: Destino;
  publicadoEn: string;
  autorId: string;
};
export type EstadoDesvio = 'recibido' | 'en revisión' | 'cerrado';
export type Desvio = { id: string; operadorId: string; texto: string; estado: EstadoDesvio; fecha: string };
export type Anuncio = { id: string; tipo: 'General' | 'Seguridad'; texto: string; destino: Destino; fecha: string };
export type FichaPersonal = {
  personaId: string;
  domicilio: string;
  historia: string;
  cv: { periodo: string; cargo: string }[];
  estudios: string[];
  documentos: { titulo: string; vence?: string }[];
};
export type EvaluacionInstructor = { operadorId: string; instructorId: string; calificacion: number; anotacion: string; fecha: string };
export type Observacion = { id: string; instructorId: string; tipo: 'Cambios' | 'Nuevas ideas' | 'Alerta de entrenamiento'; texto: string; fecha: string };
export type EvaluacionJefatura = { personaId: string; jefaturaId: string; competencias: string; nota: string; fecha: string };
export type Mensaje = { id: string; de: string; para: string; tipo: 'duda personal' | 'duda operacional'; texto: string; fecha: string; respuesta?: string; /** La persona ya vio la respuesta. */ vista?: boolean };
export type PaseV2 = { personaId: string; reciboId: string; vence: string };
export type Visibilidad = 'area' | 'privado';
export type CampoPerfil = 'rut' | 'cargo' | 'grupo' | 'autorizaciones' | 'reconocimientos' | 'contacto' | 'domicilio' | 'historia' | 'cv' | 'documentos';
export type PerfilV2 = { personaId: string; visibilidad: Record<CampoPerfil, Visibilidad>; destacadas: string[] };
export type MotivoCierre = 'No se presentó' | 'Se reprogramó' | 'Otro';
export type CierreSolicitud = { reciboId: string; motivo: MotivoCierre; nota?: string; fecha: string };
export type EstadoNecesidad = 'abierta' | 'con interesados' | 'acordada' | 'cerrada' | 'vencida';
export type Necesidad = {
  id: string;
  duenoId: string;
  titulo: string;
  descripcion: string;
  tema: string;
  destino: Destino;
  vence: string;
  estado: EstadoNecesidad;
  publicadaEn: string;
  motivoCierre?: string;
};
export type Interes = { necesidadId: string; personaId: string; nota: string; fecha: string; descartado?: boolean };
export type AcuerdoNecesidad = { necesidadId: string; elegidoId: string; que: string; cuando: string; revision: string; estado: 'por confirmar' | 'confirmado' | 'rechazado'; fecha: string };
export type Actor = { rol: Rol; personaId: string };
export type Programa = Recibo['programa'];
export type Medalla = { personaId: string; programa: Programa; equipo: string; reciboId: string; fecha: string };
export type Carta = { id: string; de: string; para: string; texto: string; fecha: string };
/** Cada hecho de un trámite, con su fecha y quién lo hizo («Datos de partida»). `ref` es el
 * recibo, o el documento en una lectura. */
export type TipoHecho = 'pedida' | 'aceptada' | 'rechazada' | 'teorica' | 'practica' | 'certificada' | 'devuelta' | 'validada'
  | 'revisada' | 'anulada' | 'cerrada' | 'lectura';
export type Hecho = { tipo: TipoHecho; ref: string; por: string; fecha: string };
/** Revisión de calidad de una certificación validada. */
export type Calidad = { estado: 'en-revision' | 'revisada' | 'anulada'; por?: string; fecha?: string; motivo?: string };
export const CLAVES_BRECHA = ['frenado', 'radio', 'reversa', 'carguio', 'senaletica', 'inspeccion'] as const;
export type ClaveBrecha = typeof CLAVES_BRECHA[number];

export type EstadoMaqueta = {
  version: 1;
  reloj: number;
  recibos: Recibo[];
  solicitudes: Solicitud[];
  pases: PaseV2[];
  etapas: Record<string, { teorica: number; practica: number }>;
  brechas: Record<string, { texto: string; cerrada: boolean; clave?: ClaveBrecha }>;
  lecturas: Record<string, string[]>;
  materiales: Material[];
  desvios: Desvio[];
  anuncios: Anuncio[];
  mensajes: Mensaje[];
  perfiles: PerfilV2[];
  cierres: CierreSolicitud[];
  necesidades: Necesidad[];
  intereses: Interes[];
  acuerdos: AcuerdoNecesidad[];
  correcciones: Record<string, string[]>;
  reemplazos: Record<string, string>;
  cartas: Carta[];
  fichas: FichaPersonal[];
  evaluacionesInstructor: EvaluacionInstructor[];
  observaciones: Observacion[];
  evaluacionesJefatura: EvaluacionJefatura[];
  asignados: Record<string, { programa: Programa; instructorId?: string }>;
  /** Etapa más alta ya celebrada por persona (1 a 4): la celebración ocurre una sola vez. */
  celebradas: Record<string, number>;
  /** Imagen de perfil por persona: el id de un arquetipo de Vespi o una foto propia como data URL. */
  avatares: Record<string, string>;
  /** Quién abrió cada documento: la lectura se confirma solo después de abrirlo (por persona). */
  aperturas: Record<string, string[]>;
  /** Línea de tiempo de los trámites y de las lecturas. Los de fecha anterior a FECHA_MAQUETA son de partida. */
  hechos: Hecho[];
  /** Revisión de calidad por recibo validado. Sin entrada, un recibo validado está en revisión. */
  calidad: Record<string, Calidad>;
  /** Respuesta a «¿Es tu primera vez aquí?», por persona. */
  primeraVez: Record<string, 'si' | 'no'>;
  bienvenidaCerrada: Record<string, true>;
  /** Señales revisadas: clave `destinatarioId|senalId`, valor la fecha. Lo que una persona revisa no se lo oculta a otra. */
  senalesRevisadas: Record<string, string>;
  /** Certificados que cada persona descargó. No es un dato de trabajo. */
  descargas: Record<string, string[]>;
};
