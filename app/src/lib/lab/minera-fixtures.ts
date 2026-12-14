import type { Pedido, Persona, Recibo, Rol } from './three-step';
import type { Solicitud } from './solicitud';

export const roles: Record<Rol, string> = {
  operador: 'Operador',
  instructor: 'Instructor',
  jefatura: 'Jefatura',
};

const personasBase: Omit<Persona, 'rut'>[] = [
  { id: 'alumno-1', nombre: 'Eliana Brumaclara', cargo: 'Operadora de equipos', area: 'Transporte', grupo: 1, rol: 'operador' },
  { id: 'alumno-2', nombre: 'Darío Claropeñal', cargo: 'Operador de equipos', area: 'Carguío', grupo: 2, rol: 'operador' },
  { id: 'alumno-3', nombre: 'Amalia Ventocerro', cargo: 'Operadora de equipos', area: 'Perforación', grupo: 3, rol: 'operador' },
  { id: 'alumno-4', nombre: 'Iván Piedralba', cargo: 'Operador de equipos', area: 'Servicios', grupo: 4, rol: 'operador' },
  { id: 'alumno-5', nombre: 'Nerea Lomasol', cargo: 'Operadora de equipos', area: 'Carguío', grupo: 1, rol: 'operador' },
  { id: 'alumno-6', nombre: 'Simón Pradocobre', cargo: 'Operador de equipos', area: 'Transporte', grupo: 2, rol: 'operador' },
  { id: 'alumno-7', nombre: 'Rita Ciernoluz', cargo: 'Operadora de equipos', area: 'Servicios', grupo: 3, rol: 'operador' },
  { id: 'alumno-8', nombre: 'Lucas Rocaniebla', cargo: 'Operador de equipos', area: 'Perforación', grupo: 4, rol: 'operador' },
  { id: 'instructor', nombre: 'Gabriel Laderalba', cargo: 'Instructor de equipos', area: 'Transporte', grupo: 1, rol: 'instructor' },
  { id: 'jefatura', nombre: 'Mara Cumbreluz', cargo: 'Jefa de instrucción', area: 'Transporte', grupo: 1, rol: 'jefatura' },
];

export const personas: Persona[] = personasBase.map((persona, i) => {
  const cuerpo = String(99_900_001 + i);
  const suma = [...cuerpo].reverse().reduce((total, digito, lugar) => total + Number(digito) * (2 + lugar % 6), 0);
  const dv = '0123456789K'[(11 - suma % 11) % 11];
  return { ...persona, rut: cuerpo.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2.$3') + '-' + dv };
});

export const operador = personas[0];
export const instructor = personas[8];
export const jefatura = personas[9];
export const alumnos = personas.filter(persona => persona.rol === 'operador');

export const programas: Record<Recibo['programa'], string> = {
  Inicia: 'Instrucción inicial para operadores nuevos.',
  Puedo: 'Reinstrucción en procedimientos de operación.',
  Más: 'Incorporación de nuevas series de máquinas o equipos.',
  Avanza: 'Instrucción en nuevas tecnologías.',
};

type Instruccion = Omit<Pedido, 'alumnoId'>;
export const instruccionPorAlumno: Record<string, Instruccion> = {
  'alumno-1': { programa: 'Más', equipo: 'CAEX serie E', tema: 'Operación en una nueva serie de CAEX' },
  'alumno-2': { programa: 'Inicia', equipo: 'Pala de carguío', tema: 'Instrucción inicial en carguío' },
  'alumno-3': { programa: 'Avanza', equipo: 'Perforadora', tema: 'Lectura del panel digital de perforación' },
  'alumno-4': { programa: 'Puedo', equipo: 'Camión de servicios', tema: 'Reinstrucción en procedimientos de servicios' },
  'alumno-5': { programa: 'Más', equipo: 'Cargador frontal', tema: 'Operación en una nueva serie de cargadores' },
  'alumno-6': { programa: 'Inicia', equipo: 'CAEX', tema: 'Instrucción inicial en transporte' },
  'alumno-7': { programa: 'Avanza', equipo: 'Camión de servicios', tema: 'Lectura del panel digital de equipos' },
  'alumno-8': { programa: 'Puedo', equipo: 'Perforadora', tema: 'Reinstrucción en procedimientos de perforación' },
};

export function crearRecibo(alumnoId: string, instruccion: Instruccion, numero: string): Recibo {
  return {
    ...instruccion, alumnoId, id: 'certificado-' + numero, numero,
    pasos: [
      { rol: 'operador', personaId: alumnoId, accion: 'pidió' },
      { rol: 'instructor', personaId: instructor.id, accion: 'certificó' },
      { rol: 'jefatura', personaId: jefatura.id, accion: 'validó' },
    ],
  };
}

const terminado = crearRecibo(operador.id,
  { programa: 'Puedo', equipo: 'CAEX', tema: 'Freno de servicio ante sobrevelocidad' }, '001');
const enValidacion = crearRecibo(alumnos[1].id, instruccionPorAlumno[alumnos[1].id], '002');
const solicitado = crearRecibo(alumnos[2].id, instruccionPorAlumno[alumnos[2].id], '003');
terminado.pasos[0].fecha = '2026-11-12T13:00:00Z';
terminado.pasos[1].fecha = '2026-11-13T14:00:00Z';
terminado.pasos[2].fecha = '2026-11-14T14:30:00Z';
enValidacion.pasos[0].fecha = '2026-11-18T12:00:00Z';
enValidacion.pasos[1].fecha = '2026-11-19T13:00:00Z';
solicitado.pasos[0].fecha = '2026-11-22T16:00:00Z';

export const recibosIniciales = [terminado, enValidacion, solicitado];

export const solicitudesIniciales: Solicitud[] = [{
  recibo: crearRecibo(alumnos[3].id, instruccionPorAlumno[alumnos[3].id], '004'),
  fecha: '2026-11-25T14:00:00Z',
}];

export const fechaMaqueta = '2026-11-26T15:00:00Z';
export const vencimientos: Partial<Record<string, string>> = { 'certificado-000': '2026-11-10', 'certificado-001': '2026-12-12' };
export const brechasPorAlumno: Partial<Record<string, string>> = {
  'alumno-5': 'Confirmar la revisión previa al turno durante una práctica supervisada.',
  'alumno-7': 'Repasar las alertas del panel antes de la evaluación final.',
};

export const perfilOperador = {
  documentos: [
    { titulo: 'Registro de instrucción', texto: 'Ficha de ingreso al grupo 1 y registro de evaluación inicial en transporte.' },
    { titulo: 'Historia personal', texto: 'Ingresó al programa Inicia y completó la reinstrucción del programa Puedo.' },
    { titulo: 'CV', texto: 'Operadora de equipos de transporte. Formación de simulación en CAEX y revisión de procedimientos.' },
  ],
};

export const perfilInstructor = { categoria: 'Instructor de terreno', promedio: 7 };

export const evaluaciones = [
  { etapa: 'Teórica', documento: 'Documento de inicio del programa', detalle: 'Revisión de conocimientos y análisis de casos del equipo asignado.', resultado: 6.4, brecha: 'Cerrada tras repasar el procedimiento de revisión previo al turno.' },
  { etapa: 'Práctica', documento: 'Documento de evaluación en terreno', detalle: 'Observación de la preparación del equipo y ejecución de una maniobra supervisada.', resultado: 6.8, brecha: 'Cerrada tras una segunda práctica supervisada.' },
];

export const etapasInstruccion = [
  { titulo: 'Documento de inicio', detalle: 'Etapa teórica. Revisión del programa y del equipo asignado.' },
  { titulo: 'Evaluación diagnóstica', detalle: 'Etapa teórica. Revisión de conocimientos y procedimientos.' },
  { titulo: 'Cierre de brechas', detalle: 'Etapa práctica. Refuerzo y práctica supervisada en terreno.' },
  { titulo: 'Evaluación final', detalle: 'Resultados teóricos y prácticos para certificación.' },
];

export const historialEvaluaciones = [
  ['Antiguas', 'Puedo · evaluación final aprobada.'],
  ['Diagnóstica', 'Más · conocimientos revisados y brechas cerradas en terreno.'],
];

export const dudas = ['Dudas personales', 'Duda operacional', 'Reporte de desvíos'];
export const reconocimientos = {
  carta: { titulo: 'Carta de felicitación', texto: 'Por compartir observaciones de seguridad con el grupo durante la instrucción.' },
  medallas: ['Práctica completa', 'Apoyo al grupo'],
};
export const observaciones = ['Repasar la lista de verificación al comienzo del turno.', 'Registrar los acuerdos después de cada práctica supervisada.'];
export const avisos = [
  { titulo: 'Cambios', texto: 'La próxima evaluación práctica se revisa con el grupo antes del turno.' },
  { titulo: 'Nuevas ideas', texto: 'Usar casos breves para preparar la evaluación diagnóstica.' },
  { titulo: 'Alerta de entrenamiento', texto: 'Revisar las evaluaciones finales pendientes.' },
];

export const desviosAbiertos = [
  { titulo: 'Demarcación incompleta en zona de práctica', area: 'Carguío', estado: 'En revisión' },
];
