// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { crearRecibo, personas as personasV1, reconocimientos, avisos } from '../minera-fixtures.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { avanzar, type Persona, type Recibo } from '../three-step.ts';
import type { Solicitud } from '../solicitud';
import type {
  Anuncio, Calidad, Carta, CierreSolicitud, Desvio, EstadoMaqueta, EvaluacionInstructor,
  FichaPersonal, Hecho, Interes, Material, Necesidad, Observacion, PerfilV2, Programa,
} from './tipos';

export const FECHA_MAQUETA = '2026-12-07T15:00:00Z';
const fechaRegistro = '2026-11-28T15:00:00Z';
export const marcaDocumental = '/lab/material/freno-servicio-v1';
export const areas = ['Transporte', 'Carguío', 'Servicios', 'Perforación'] as const;
export const gruposV2 = [1, 2, 3, 4] as const;
export const programasV2: readonly Programa[] = ['Inicia', 'Puedo', 'Más', 'Avanza'];
export const equipoPorArea: Record<Persona['area'], string> = {
  Transporte: 'CAEX serie E', Carguío: 'Pala de carguío', Servicios: 'Camión de servicios', Perforación: 'Perforadora',
};

const nombres = ['Celia', 'Teo', 'Lina', 'Ciro', 'Alba', 'Joel', 'Inés', 'León', 'Vera', 'Saúl', 'Nadia', 'Bastián', 'Sara', 'Mateo', 'Luz', 'Nicolás', 'Rocío', 'Tadeo'];
const apellidos = ['Vetaluz', 'Ríocobre', 'Cordaluna', 'Solumbría', 'Lomaviento', 'Dunaclara', 'Quebradaluz', 'Arenacielo', 'Cierroverde', 'Melladuna', 'Piedravela', 'Rocabruma', 'Bajoloma', 'Escorialba'];
const cargos = {
  Transporte: ['Operador de camión de extracción (CAEX)', 'Operadora de camión de extracción (CAEX)'],
  Carguío: ['Palero', 'Palera'],
  Servicios: ['Operador de equipo de servicio', 'Operadora de equipo de servicio'],
  Perforación: ['Operador de perforadora', 'Operadora de perforadora'],
};
// Ningún nombre de pila se repite: «Joel Dunaclara» y «Joel Melladuna» en la misma lista se leían como un nombre
// que cambiaba. El primero conserva el suyo; al repetido le toca uno de la reserva.
const reserva = ['Amaru', 'Belén', 'Dante', 'Elisa', 'Fabián', 'Gema', 'Iván', 'Julia', 'Kevin', 'Lorena', 'Maite', 'Noel', 'Olga', 'Pablo', 'Renata', 'Simón', 'Tania', 'Ulises', 'Violeta', 'Yago'];
const usados = new Set(personasV1.map(p => p.nombre.split(' ')[0]).concat(['Irene', 'Hugo', 'Marta', 'Félix', 'Dora', 'Elías', 'Nora', 'Rubén']));
function nombreUnico(pila: string, apellido: string): string {
  let elegido = pila;
  while (usados.has(elegido)) elegido = reserva.shift() ?? elegido + ' ' + apellido[0];
  usados.add(elegido);
  return `${elegido} ${apellido}`;
}
const nombresDeMujer = new Set(['Celia', 'Lina', 'Alba', 'Inés', 'Vera', 'Nadia', 'Sara', 'Luz', 'Rocío', 'Belén', 'Elisa', 'Gema', 'Julia', 'Lorena', 'Maite', 'Olga', 'Renata', 'Tania', 'Violeta']);
const operadores: Omit<Persona, 'rut'>[] = areas.flatMap((area, a) => {
  const base = personasV1.filter(p => p.area === area && p.rol === 'operador');
  const cantidad = area === 'Transporte' ? 24 : 4;
  return Array.from({ length: cantidad }, (_, i) => {
    const original = base[i];
    const nombre = original?.nombre ?? nombreUnico(nombres[(i + a * 4) % nombres.length], apellidos[(i + a * 3) % apellidos.length]);
    // El cargo sigue al nombre: «Operadora» para un nombre de mujer.
    const mujer = original ? /^(Operadora|Palera)/.test(original.cargo) : nombresDeMujer.has(nombre.split(' ')[0]);
    return {
      id: original?.id ?? `alumno-${a === 0 ? i + 7 : 29 + (a - 1) * 2 + i}`,
      nombre,
      cargo: cargos[area][mujer ? 1 : 0],
      area,
      grupo: gruposV2[i % 4],
      rol: 'operador',
    };
  });
});

// Cálculo y formato de minera-fixtures.ts.
// Tres instructores en Transporte, para que comparar tenga sentido, y uno por cada otra área.
// Gabriel Laderalba (`instructor`) lleva los grupos 1 y 2 y es el que se recorre con «Ver como».
// Van al final de la lista para no mover el RUT de nadie.
const instructoresNuevos: Omit<Persona, 'rut'>[] = [
  { id: 'instructor-3', nombre: 'Irene Salarclara', cargo: 'Instructora de equipos', area: 'Transporte', grupo: 3, rol: 'instructor' },
  { id: 'instructor-4', nombre: 'Hugo Vetarrosa', cargo: 'Instructor de equipos', area: 'Transporte', grupo: 4, rol: 'instructor' },
  { id: 'instructor-carguio', nombre: 'Marta Bordecielo', cargo: 'Instructora de equipos', area: 'Carguío', grupo: 1, rol: 'instructor' },
  { id: 'instructor-servicios', nombre: 'Félix Tolvalba', cargo: 'Instructor de equipos', area: 'Servicios', grupo: 1, rol: 'instructor' },
  { id: 'instructor-perforacion', nombre: 'Dora Faldaverde', cargo: 'Instructora de equipos', area: 'Perforación', grupo: 1, rol: 'instructor' },
];
// La tercera firma es de la jefatura del área de la persona.
// Antes, las diez certificaciones de las otras áreas iban a nombre de la jefatura de Transporte.
const jefaturasNuevas: Omit<Persona, 'rut'>[] = [
  { id: 'jefatura-carguio', nombre: 'Elías Rajoverde', cargo: 'Jefe de instrucción', area: 'Carguío', grupo: 1, rol: 'jefatura' },
  { id: 'jefatura-servicios', nombre: 'Nora Bancoalba', cargo: 'Jefa de instrucción', area: 'Servicios', grupo: 1, rol: 'jefatura' },
  { id: 'jefatura-perforacion', nombre: 'Rubén Taludclaro', cargo: 'Jefe de instrucción', area: 'Perforación', grupo: 1, rol: 'jefatura' },
];
const jefaturaDeArea: Record<Persona['area'], string> = {
  Transporte: 'jefatura', Carguío: 'jefatura-carguio', Servicios: 'jefatura-servicios', Perforación: 'jefatura-perforacion',
};
const instructorDeArea: Record<Persona['area'], string> = {
  Transporte: 'instructor', Carguío: 'instructor-carguio', Servicios: 'instructor-servicios', Perforación: 'instructor-perforacion',
};
/** El instructor que le corresponde a una persona por su área y su grupo. */
export function instructorPorDefecto(persona: Pick<Persona, 'area' | 'grupo'>): string {
  if (persona.area !== 'Transporte') return instructorDeArea[persona.area];
  return persona.grupo === 3 ? 'instructor-3' : persona.grupo === 4 ? 'instructor-4' : 'instructor';
}

export const personasV2: Persona[] = [...operadores, ...personasV1.filter(p => p.rol !== 'operador'), ...instructoresNuevos, ...jefaturasNuevas].map((persona, i) => {
  const cuerpo = String(99_900_001 + i);
  const suma = [...cuerpo].reverse().reduce((total, digito, lugar) => total + Number(digito) * (2 + lugar % 6), 0);
  const dv = '0123456789K'[(11 - suma % 11) % 11];
  return { ...persona, rut: cuerpo.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2.$3') + '-' + dv };
});

const transporte = operadores.filter(p => p.area === 'Transporte');
export const asignadosV2: EstadoMaqueta['asignados'] = Object.fromEntries(
  operadores.slice(0, 30).map((p, i) => [p.id, { programa: p.id === 'alumno-1' ? 'Más' : programasV2[i % 4], instructorId: instructorPorDefecto(p) }]),
);

const hora = (dia: string) => dia + 'T15:00:00Z';
// Cada recibo lo firma el instructor de esa persona. `dias` son las fechas de las firmas ya puestas.
function reciboDe(persona: typeof operadores[number], programa: Programa, numero: number, firmas: 1 | 2 | 3,
  dias: string[] = ['2026-11-20', '2026-11-21', '2026-11-22']): Recibo {
  let recibo = crearRecibo(persona.id, {
    programa, equipo: equipoPorArea[persona.area], tema: `Evaluación de operación en ${persona.area.toLowerCase()}`,
  }, String(numero).padStart(3, '0'));
  recibo = { ...recibo, pasos: [recibo.pasos[0], { ...recibo.pasos[1], personaId: instructorPorDefecto(persona) }, { ...recibo.pasos[2], personaId: jefaturaDeArea[persona.area] }] };
  const cadena = ['operador', 'instructor', 'jefatura'] as const;
  for (let i = 0; i < firmas; i++) recibo = avanzar(recibo, cadena[i], hora(dias[i]));
  return recibo;
}

// Los datos provocan al menos un caso de cada señal y uno que no. Los grupos van por índice: 1, 2, 3, 4, 1…
const autorizaciones = [
  reciboDe(transporte[0], 'Inicia', 1, 3),
  reciboDe(transporte[0], 'Puedo', 2, 3),
  // La novena de la lista (grupo 2, de Gabriel) no tiene ningún hecho desde octubre: «sin avance».
  ...transporte.slice(1, 21).map((persona, i) => reciboDe(persona, programasV2[i % 4], i + 3, 3,
    i === 8 ? ['2026-10-10', '2026-10-11', '2026-10-12'] : undefined)),
];
// Por validar. El instructor del grupo 4 certificó cuatro veces en la última semana: «certifica rápido».
const porValidar = [
  reciboDe(transporte[21], 'Inicia', 23, 2, ['2026-12-01', '2026-12-04']),
  reciboDe(transporte[22], 'Inicia', 24, 2, ['2026-12-02', '2026-12-05']),
  reciboDe(transporte[23], 'Inicia', 25, 2, ['2026-12-02', '2026-12-05']),
  reciboDe(transporte[3], 'Avanza', 27, 2, ['2026-11-29', '2026-12-02']),
  reciboDe(transporte[7], 'Avanza', 28, 2, ['2026-11-30', '2026-12-03']),
  reciboDe(transporte[11], 'Avanza', 29, 2, ['2026-12-01', '2026-12-04']),
];
const reprogramada = reciboDe(transporte[1], 'Puedo', 26, 1);
// Reinstrucciones en curso con Gabriel: tres con la misma brecha abierta («brecha repetida») y una con otra.
const enEvaluacion = [transporte[12], transporte[13], transporte[16], transporte[17]]
  .map((persona, i) => reciboDe(persona, 'Puedo', 30 + i, 1, ['2026-11-30']));
// Una solicitud que el instructor del grupo 3 no ha respondido en siete días: «espera larga».
const sinResponder = reciboDe(transporte[14], 'Más', 34, 1, ['2026-11-30']);
// Las otras tres áreas: la jefatura de Transporte solo ve sus cifras. Carguío 3 de 4, Servicios 4 de 4, Perforación 2 de 4.
const deArea = (area: Persona['area']) => operadores.filter(p => p.area === area);
const otrasAreas = [
  ...deArea('Carguío').slice(0, 3).map((p, i) => reciboDe(p, programasV2[i % 4], 35 + i, 3, ['2026-11-10', '2026-11-11', '2026-11-12'])),
  ...deArea('Servicios').map((p, i) => reciboDe(p, programasV2[i % 4], 38 + i, 3, ['2026-11-13', '2026-11-14', '2026-11-15'])),
  ...deArea('Perforación').slice(0, 2).map((p, i) => reciboDe(p, programasV2[i % 4], 42 + i, 3, ['2026-11-16', '2026-11-17', '2026-11-18'])),
  reciboDe(deArea('Perforación')[2], 'Inicia', 44, 1, ['2026-12-03']),
];
export const recibosV2: Recibo[] = [...autorizaciones, ...porValidar, reprogramada, ...enEvaluacion, sinResponder, ...otrasAreas];
export const solicitudesV2: Solicitud[] = recibosV2.map(recibo => ({
  recibo, fecha: recibo.pasos[0].fecha!, ...(recibo.id !== sinResponder.id && { decision: { estado: 'aceptada' as const } }),
}));
export const etapasV2: EstadoMaqueta['etapas'] = Object.fromEntries([
  ...recibosV2.filter(r => r.pasos[1].fecha).map(r => [r.id, { teorica: 5, practica: 5 }]),
  // The fourth one already finished every step: an instructor who has just arrived can certify and sign right away.
  ...enEvaluacion.map((r, i) => [r.id, { teorica: 5, practica: i === 3 ? 5 : 3 }]),
]);
// Cinco autorizaciones del área vencen en la semana del 21 de diciembre («vencen juntas»); tres ya vencieron.
const venceEnDiciembre: Record<number, string> = { 1: '2026-12-23', 2: '2026-12-22', 5: '2026-12-22', 6: '2026-12-24', 9: '2026-12-24' };
export const vencimientosV2: Record<string, string> = Object.fromEntries([
  ...autorizaciones.map(({ id }, i) => [id, venceEnDiciembre[i] ?? (i >= 19 ? '2026-11-30' : '2027-11-22')]),
  ...otrasAreas.filter(r => r.pasos[2].fecha).map(({ id }) => [id, '2027-11-12']),
]);
const frenado = { texto: 'Frenado en pendiente con carga', cerrada: false, clave: 'frenado' } as const;
export const brechasV2: EstadoMaqueta['brechas'] = {
  [porValidar[0].id]: { texto: 'Revisión del equipo al inicio del turno', cerrada: true, clave: 'inspeccion' },
  [porValidar[2].id]: { texto: 'Uso de la radio en el cruce de rampas', cerrada: true, clave: 'radio' },
  [enEvaluacion[0].id]: frenado, [enEvaluacion[1].id]: frenado, [enEvaluacion[2].id]: frenado,
  [enEvaluacion[3].id]: { texto: 'Uso de la radio en el cruce de rampas', cerrada: true, clave: 'radio' },
};
// Revisión de calidad de partida: casi todas revisadas, cuatro en revisión y una anulada (grupo 4).
const enRevision = new Set([autorizaciones[1].id, autorizaciones[4].id, autorizaciones[12].id, autorizaciones[17].id]);
const anulada = autorizaciones[16].id;
export const calidadV2: Record<string, Calidad> = Object.fromEntries(autorizaciones.map(({ id }) => [id,
  id === anulada ? { estado: 'anulada', por: 'jefatura', fecha: hora('2026-12-01'), motivo: 'El registro de la etapa práctica no coincide con la bitácora del turno.' }
    : enRevision.has(id) ? { estado: 'en-revision' } : { estado: 'revisada', por: 'jefatura', fecha: hora('2026-11-25') },
]));
export const cierresV2: CierreSolicitud[] = [{ reciboId: reprogramada.id, motivo: 'Se reprogramó', fecha: fechaRegistro }];
// La línea de tiempo de partida sale de los recibos: cada hecho con su fecha y quién lo hizo.
export const hechosV2: Hecho[] = recibosV2.flatMap(recibo => {
  const [pide, certifica, valida] = recibo.pasos;
  const hechos: Hecho[] = [{ tipo: 'pedida', ref: recibo.id, por: pide.personaId, fecha: pide.fecha! }];
  const enCurso = enEvaluacion.some(r => r.id === recibo.id);
  if (recibo.id !== sinResponder.id) hechos.push({ tipo: 'aceptada', ref: recibo.id, por: certifica.personaId, fecha: enCurso ? hora('2026-12-01') : pide.fecha! });
  if (enCurso) hechos.push({ tipo: 'teorica', ref: recibo.id, por: certifica.personaId, fecha: hora('2026-12-03') });
  if (certifica.fecha) {
    hechos.push({ tipo: 'teorica', ref: recibo.id, por: certifica.personaId, fecha: certifica.fecha },
      { tipo: 'practica', ref: recibo.id, por: certifica.personaId, fecha: certifica.fecha },
      { tipo: 'certificada', ref: recibo.id, por: certifica.personaId, fecha: certifica.fecha });
  }
  if (valida.fecha) hechos.push({ tipo: 'validada', ref: recibo.id, por: valida.personaId, fecha: valida.fecha });
  const calidad = calidadV2[recibo.id];
  if (calidad?.fecha && calidad.estado !== 'en-revision') hechos.push({ tipo: calidad.estado, ref: recibo.id, por: calidad.por!, fecha: calidad.fecha });
  const cierre = cierresV2.find(c => c.reciboId === recibo.id);
  if (cierre) hechos.push({ tipo: 'cerrada', ref: recibo.id, por: pide.personaId, fecha: cierre.fecha });
  return hechos;
}).sort((a, b) => a.fecha.localeCompare(b.fecha));
// «Lo que firmas será revisado»: anuncio fijo, visible para todos desde el primer ingreso.
export const ANUNCIO_REVISION = 'anuncio-revision';
export const anunciosV2: Anuncio[] = [{
  id: ANUNCIO_REVISION, tipo: 'General', destino: { tipo: 'todos' }, fecha: fechaRegistro,
  texto: 'Lo que firmas será revisado. Cada certificado validado pasa por una revisión de calidad. Si una certificación se anula, la autorización deja de estar vigente y queda registrado quién firmó cada paso.',
}];
export const fichasV2: FichaPersonal[] = personasV2.map((persona, i) => ({
  personaId: persona.id,
  domicilio: `Pasaje Cerro de Papel ${100 + i}, Villa Quebrada Azul`,
  historia: `Se incorporó al equipo de ${persona.area} y completó la inducción del área.`,
  cv: [{ periodo: '2022 a 2024', cargo: 'Apoyo de turno' }, { periodo: 'Desde 2024', cargo: persona.cargo }],
  estudios: ['Formación técnica en operación de equipos'],
  documentos: [
    { titulo: 'Licencia interna', vence: '2027-03-01' },
    { titulo: 'Examen ocupacional', vence: '2027-06-15' },
    { titulo: 'Curso de inducción', vence: '2027-12-07' },
  ],
}));
export const perfilesV2: PerfilV2[] = personasV2.map(persona => ({
  personaId: persona.id,
  visibilidad: {
    rut: 'privado', cargo: 'area', grupo: 'area', autorizaciones: 'area', reconocimientos: 'area',
    contacto: 'privado', domicilio: 'privado', historia: 'privado', cv: 'area', documentos: 'privado',
  },
  destacadas: [],
}));
export const materialesV2: Material[] = [{
  id: 'freno-servicio', titulo: 'Uso del freno de servicio ante sobrevelocidad, CAEX',
  formatos: { pdf: marcaDocumental + '.pdf', docx: marcaDocumental + '.docx', vistaPrevia: marcaDocumental + '.html' },
  destino: { tipo: 'area', area: 'Transporte' }, publicadoEn: fechaRegistro, autorId: 'instructor',
}, {
  // Publicado hace trece días para el grupo 3 y leído por dos de seis: «documento sin leer».
  id: 'calendario-diciembre', titulo: 'Calendario de evaluaciones de diciembre, grupo 3',
  formatos: { pdf: '/lab/material/calendario-evaluaciones-v1.pdf' },
  destino: { tipo: 'grupo', grupo: 3, area: 'Transporte' }, publicadoEn: '2026-11-24T15:00:00Z', autorId: 'instructor-3',
}];
export const lecturasV2: Record<string, string[]> = {
  'freno-servicio': transporte.slice(6).map(({ id }) => id),
  'calendario-diciembre': [transporte[2].id, transporte[6].id],
};
export const desviosV2: Desvio[] = [
  { id: 'desvio-1', operadorId: transporte[0].id, texto: 'Demarcación incompleta en la zona de práctica.', estado: 'recibido', fecha: fechaRegistro },
  { id: 'desvio-2', operadorId: transporte[1].id, texto: 'Falta una señal en el acceso al circuito de entrenamiento.', estado: 'en revisión', fecha: fechaRegistro },
  { id: 'desvio-3', operadorId: transporte[2].id, texto: 'El plano del circuito de práctica quedó desactualizado.', estado: 'cerrado', fecha: fechaRegistro },
];
export const tendenciaV2 = [
  { mes: 'Julio', porcentaje: 67 }, { mes: 'Agosto', porcentaje: 72 }, { mes: 'Septiembre', porcentaje: 70 },
  { mes: 'Octubre', porcentaje: 79 }, { mes: 'Noviembre', porcentaje: 81 },
];
export const evaluacionesInstructorV2: EvaluacionInstructor[] = [
  { calificacion: 6.6, anotacion: 'Explicó cada paso antes de la práctica.' },
  { calificacion: 6.4, anotacion: 'El repaso del diagnóstico me ayudó a preparar la práctica.' },
  { calificacion: 6.8, anotacion: 'Tuve tiempo de practicar antes de la evaluación.' },
  { calificacion: 6.6, anotacion: 'Las observaciones fueron claras y concretas.' },
].map((e, i) => ({ ...e, operadorId: transporte[[0, 1, 4, 5][i]].id, instructorId: 'instructor', fecha: fechaRegistro })).concat([
  { calificacion: 6.2, anotacion: 'Fue clara con las fechas de cada etapa.', i: 2 },
  { calificacion: 6.0, anotacion: 'Respondió mis dudas el mismo día.', i: 6 },
  { calificacion: 6.4, anotacion: 'Repasamos la práctica antes de la evaluación.', i: 10 },
  { calificacion: 6.9, anotacion: 'La evaluación fue rápida.', i: 3 },
  { calificacion: 7.0, anotacion: 'Todo bien.', i: 7 },
  { calificacion: 6.8, anotacion: 'Sin observaciones.', i: 11 },
].map(({ i, ...e }) => ({ ...e, operadorId: transporte[i].id, instructorId: instructorPorDefecto(transporte[i]), fecha: fechaRegistro })));
export const observacionesV2: Observacion[] = avisos.map((aviso, i) => ({
  id: `observacion-${i + 1}`, instructorId: 'instructor', tipo: aviso.titulo as Observacion['tipo'], texto: aviso.texto,
  fecha: aviso.titulo === 'Alerta de entrenamiento' ? '2026-12-05T15:00:00Z' : fechaRegistro,
}));
export const cartasV2: Carta[] = [{ id: 'carta-1', de: 'instructor', para: 'alumno-1', texto: reconocimientos.carta.texto, fecha: fechaRegistro }];
export const necesidadesV2: Necesidad[] = [
  { id: 'necesidad-1', duenoId: 'alumno-1', titulo: 'Reforzar la práctica de frenado en CAEX serie E', descripcion: 'Busco apoyo para repasar el procedimiento antes de la próxima evaluación.', tema: 'CAEX serie E', destino: { tipo: 'area', area: 'Transporte' }, vence: '2026-12-20', estado: 'con interesados', publicadaEn: fechaRegistro },
  { id: 'necesidad-2', duenoId: transporte[1].id, titulo: 'Repasar inspección previa', descripcion: 'Revisar la lista de chequeo con otra persona del grupo.', tema: 'Inspección de equipos', destino: { tipo: 'todos' }, vence: '2026-12-01', estado: 'vencida', publicadaEn: fechaRegistro },
];
export const interesesV2: Interes[] = [
  { necesidadId: 'necesidad-1', personaId: transporte[1].id, nota: 'Puedo acompañarte al terminar el turno.', fecha: fechaRegistro },
  { necesidadId: 'necesidad-1', personaId: transporte[2].id, nota: 'Tengo disponible el próximo bloque de práctica.', fecha: fechaRegistro },
];

