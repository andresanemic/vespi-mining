// La tarjeta de la persona: lo que muestra el Perfil y lo que lleva la imagen
// que se descarga. Nunca lleva un campo que la persona tenga en privado, y nunca RUT, contacto ni domicilio.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { programasV2, personasV2, perfilesV2 } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { handicap, habilidades } from './indice.ts';
import type { Persona, Rol } from '../three-step';
import type { EstadoMaqueta } from './tipos';

const porDefecto: Record<Rol, string> = { operador: 'aprendiz', instructor: 'pistas', jefatura: 'coordinador' };

export type Tarjeta = {
  nombre: string;
  /** Vacío si la persona tiene el cargo en privado. */
  cargo: string;
  /** Área y, para un operador con el grupo visible, su grupo. */
  linea: string;
  /** El programa más alto con certificado propio; `null` para quien no es operador o aún no tiene ninguno. */
  etapa: string | null;
  /** Clave de un arquetipo o una foto propia como data URL. */
  imagen: string;
  medallas: string[];
  conMedallas: boolean;
};

export function datosTarjeta(personaId: string, estado: EstadoMaqueta): Tarjeta | null {
  const persona: Persona | undefined = personasV2.find((p: Persona) => p.id === personaId);
  if (!persona) return null;
  const visible = (estado.perfiles.find(p => p.personaId === personaId) ?? perfilesV2.find((p: { personaId: string }) => p.personaId === personaId))?.visibilidad;
  const ve = (campo: 'cargo' | 'grupo' | 'reconocimientos') => visible?.[campo] !== 'privado';
  const nivel: number = persona.rol === 'operador' ? handicap(personaId, estado).nivel : 0;
  const conMedallas = ve('reconocimientos');
  const medallas: string[] = conMedallas
    ? (habilidades(personaId, estado).desbloqueadas as { programa: string; equipo: string }[]).map(m => `${m.programa} · ${m.equipo}`)
    : [];
  return {
    nombre: persona.nombre,
    cargo: ve('cargo') ? persona.cargo : '',
    linea: 'Área ' + persona.area + (persona.rol === 'operador' && ve('grupo') ? ` · Grupo ${persona.grupo}` : ''),
    etapa: nivel ? programasV2[nivel - 1] : null,
    imagen: estado.avatares[personaId] ?? porDefecto[persona.rol],
    medallas,
    conMedallas,
  };
}

/** Lo que dice la hoja antes de descargar. */
export function textoHojaTarjeta(personaId: string, estado: EstadoMaqueta): string[] {
  const tarjeta = datosTarjeta(personaId, estado);
  if (!tarjeta) return [];
  // Dice lo que lleva esta tarjeta, no una lista fija: el cargo puede estar en privado, y el instructor y la
  // jefatura no tienen programas ni medallas.
  const esOperador = personasV2.find((p: Persona) => p.id === personaId)?.rol === 'operador';
  const partes = ['tu nombre', ...(tarjeta.cargo ? ['tu cargo'] : []), 'tu área', ...(esOperador ? ['tus programas'] : []), 'tu imagen de perfil',
    ...(esOperador && tarjeta.conMedallas && tarjeta.medallas.length ? ['tus medallas'] : [])];
  const lineas = [`La imagen lleva ${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}. Al descargarla queda guardada en tu dispositivo, fuera de la app.`];
  if (esOperador && !tarjeta.conMedallas) lineas.push('Tus medallas no van, porque las tienes en privado.');
  if (!tarjeta.cargo) lineas.push('Tu cargo no va, porque lo tienes en privado.');
  return lineas;
}
