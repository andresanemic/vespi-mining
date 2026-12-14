// La Guía, la bienvenida y las ayudas. Guía la abeja, en primera
// persona, poco y preciso. Una entrada aparece cuando la persona hace en la app lo que explica; nadie gana nada por
// leerla. 
// Estructura de referencia: Football Manager (enciclopedia cuyas entradas llevan a su pantalla) y Stellar Oddity
// (guía que se desbloquea haciendo, sin premio por leer). No se copia su marca, su arte ni su texto.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA, personasV2 } from './datos.ts';
import type { Persona, Rol } from '../three-step';
import type { Ruta } from './rutas';
import type { EstadoMaqueta, Hecho, TipoHecho } from './tipos';

export type EntradaGuia = { id: string; titulo: string; texto: string; destino: Ruta; disponible: boolean };

export const AYUDAS: Record<'brecha' | 'etapa' | 'indice' | 'validar' | 'certificado', { termino: string; texto: string }> = {
  brecha: { termino: 'Brecha', texto: 'Algo que la evaluación mostró que falta reforzar. El instructor la cierra antes del resultado final.' },
  // «Programa» es Inicia, Puedo, Más o Avanza; «etapa» queda para las etapas teórica y práctica de una evaluación
  etapa: { termino: 'Programa', texto: 'Inicia, Puedo, Más y Avanza son los cuatro programas de instrucción. Tienes un programa cuando tu certificado de ese programa tiene sus tres firmas.' },
  indice: { termino: 'Índice de cumplimiento', texto: 'Va de 0 a 100. Suma autorizaciones vigentes, renovaciones pedidas a tiempo, lecturas confirmadas y brechas cerradas.' },
  validar: { termino: 'Validar', texto: 'La tercera firma, de la jefatura. Con ella la autorización queda vigente.' },
  certificado: { termino: 'Qué acredita un certificado', texto: 'Que la persona aprobó esa evaluación en ese equipo, en la fecha indicada. Al pie dice qué no acredita.' },
};
export type ClaveAyuda = keyof typeof AYUDAS;

/** Tres pasos por rol, cada uno anclado a la pantalla del Inicio: dónde estás, qué es lo tuyo y cuál es tu próximo paso. */
export function pasosBienvenida(rol: Rol, nombre = ''): { titulo: string; texto: string; ancla: 'titulo' | 'protagonista' | 'accion' }[] {
  const medio = {
    operador: 'Esta es tu ruta. Cada programa se marca cuando tu certificado tiene sus tres firmas.',
    instructor: 'Este es tu grupo. Te muestro qué programas tiene cada persona y a quién le falta algo.',
    jefatura: 'Cada día te muestro una cosa que conviene mirar, con los números que la explican.',
  }[rol];
  const fin = {
    operador: 'Aquí está siempre tu próximo paso. Hoy es este.',
    instructor: 'Aquí llega lo que espera tu firma: solicitudes, evaluaciones y mensajes.',
    jefatura: 'Aquí llega lo que espera tu firma y lo que falta revisar.',
  }[rol];
  return [
    { titulo: 'Dónde estás', texto: `Hola${nombre ? ', ' + nombre : ''}. Soy la abeja de Vespi y te acompaño aquí.`, ancla: 'titulo' },
    { titulo: 'Lo tuyo', texto: medio, ancla: 'protagonista' },
    { titulo: 'Tu próximo paso', texto: fin, ancla: 'accion' },
  ];
}

export const preguntaPrimeraVez = (personaId: string, estado: EstadoMaqueta): boolean => !estado.primeraVez[personaId];
export const muestraBienvenida = (personaId: string, estado: EstadoMaqueta): boolean =>
  estado.primeraVez[personaId] === 'si' && !estado.bienvenidaCerrada[personaId];

type Cuando = (estado: EstadoMaqueta) => boolean;
type Fila = [id: string, titulo: string, texto: string, seccion: string, cuando?: Cuando];
// Lo hecho en la app tiene fecha desde FECHA_MAQUETA en adelante; lo anterior son los datos de partida.
const enLaApp = (fecha: string) => Date.parse(fecha) >= Date.parse(FECHA_MAQUETA);
const hizo = (tipos: TipoHecho[], de: (h: Hecho, e: EstadoMaqueta) => boolean): Cuando =>
  estado => estado.hechos.some(h => tipos.includes(h.tipo) && enLaApp(h.fecha) && de(h, estado));

const filas = (personaId: string): Record<Rol, Fila[]> => {
  const reviso: Cuando = estado => Object.keys(estado.senalesRevisadas).some(clave => clave.startsWith(personaId + '|'));
  return {
    operador: [
      ['app', 'Qué es esta app', 'Aquí queda registrada tu instrucción: lo que pides, lo que tu instructor certifica y lo que la jefatura valida. Cada paso lleva la firma de quien lo hizo.', 'inicio'],
      ['ruta', 'Tu ruta', 'Hay cuatro programas: Inicia, para operadores nuevos; Puedo, para reinstrucciones; Más, cuando sumas equipos; y Avanza, cuando sumas nuevas tecnologías. Una etapa se marca cuando tienes un certificado de ese programa.', 'inicio'],
      ['acudir', 'A quién acudir', 'Tu instructor responde tus dudas en «Tu instructor te escucha». Ahí también puedes reportar un desvío.', 'mensajes'],
      ['solicitud', 'Cómo sigue tu solicitud', 'Tu instructor la acepta, registra la etapa teórica y la práctica, y certifica. Después valida la jefatura. En Instrucción ves quién la tiene y desde cuándo.', 'instruccion',
        hizo(['pedida'], h => h.por === personaId)],
      ['lectura', 'Para qué confirmas una lectura', 'Al confirmar, queda registrado que leíste el documento. Cuenta para tu índice de cumplimiento.', 'instruccion',
        hizo(['lectura'], h => h.por === personaId)],
      ['acredita', 'Qué acredita tu certificado', 'Acredita que aprobaste esa evaluación, con las tres firmas. Al pie dice qué no acredita.', 'autorizaciones',
        hizo(['validada'], (h, e) => e.recibos.some(r => r.id === h.ref && r.alumnoId === personaId))],
      ['evaluar', 'Tu evaluación al instructor', 'Tu nota y tu anotación las ven tu instructor y la jefatura, con tu nombre. Puedes cambiarla: vale la última.', 'perfil',
        e => e.evaluacionesInstructor.some(x => x.operadorId === personaId && enLaApp(x.fecha))],
      ['fuera', 'Llevar tu certificado fuera de la app', 'Descárgalo como PDF o comparte su enlace de verificación. Quien lo reciba ve las tres firmas y su estado.', 'autorizaciones',
        e => (e.descargas[personaId]?.length ?? 0) > 0],
    ],
    instructor: [
      ['app', 'Qué es esta app', 'Aquí queda registrada la instrucción de tu grupo: lo que cada persona pide, lo que tú certificas y lo que la jefatura valida.', 'inicio'],
      ['grupo', 'Tu grupo', 'En Alumnos ves a cada persona con sus programas, sus evaluaciones y sus brechas. Puedes filtrar por área, grupo y programa.', 'alumnos'],
      ['publicar', 'Publicar un documento', 'Sube un PDF o un Word y elige a quién va. Verás cuántas personas confirmaron la lectura y cuántas faltan.', 'documentos'],
      ['certificar', 'Qué firmas al certificar', 'Firmas que la persona aprobó la evaluación, con las dos etapas completas y sin brechas abiertas. Tu firma queda con tu nombre y se revisa.', 'alumnos',
        hizo(['certificada'], h => h.por === personaId)],
      ['devuelto', 'Cuando te devuelven un certificado', 'La jefatura escribe qué corregir. Registra la corrección en la ficha y certifica de nuevo. La firma anterior queda en el historial.', 'alumnos',
        hizo(['devuelta'], (h, e) => e.recibos.some(r => r.id === h.ref && r.pasos[1].personaId === personaId))],
      ['senales', 'Lo que te señalo', 'Te aviso cuando alguien lleva tiempo sin avanzar, cuando una brecha se repite en varias personas o cuando un documento tuyo no se está leyendo.', 'inicio', reviso],
    ],
    jefatura: [
      ['app', 'Qué es esta app', 'Aquí queda registrada la instrucción de tu área, con la firma de quien hizo cada paso.', 'inicio'],
      ['senal', 'La señal del día', 'Leo el conjunto y te muestro una cosa por vez, con sus números. Yo señalo dónde mirar. Tú decides qué hacer.', 'inicio'],
      ['equipo', 'Tu equipo', 'En Equipo ves cuántas personas tienen todo vigente, cómo va cada grupo y quién tiene cada programa.', 'equipo'],
      ['validar', 'Qué firmas al validar', 'Es la tercera firma. Con ella la autorización queda vigente por doce meses y el certificado entra a revisión de calidad.', 'validar',
        hizo(['validada'], h => h.por === personaId)],
      ['calidad', 'Revisión de calidad', 'Cada certificado validado se revisa. Registras «Revisada» o «Anulada», con su motivo. Al anular, la autorización deja de estar vigente.', 'validar',
        hizo(['revisada', 'anulada'], h => h.por === personaId)],
      ['senales', 'Lo que te señalo', 'Cada señal trae su porqué. Al revisarla queda marcada y te muestro la siguiente.', 'inicio', reviso],
    ],
  };
};

/** Todas las entradas del rol de esa persona; `disponible` dice cuáles ya aparecen en su Guía. */
export function entradasGuia(personaId: string, estado: EstadoMaqueta): EntradaGuia[] {
  const persona: Persona | undefined = personasV2.find((p: Persona) => p.id === personaId);
  if (!persona) return [];
  return filas(personaId)[persona.rol].map(([id, titulo, texto, seccion, cuando]) => ({
    id, titulo, texto, destino: { rol: persona.rol, seccion }, disponible: cuando ? cuando(estado) : true,
  }));
}
