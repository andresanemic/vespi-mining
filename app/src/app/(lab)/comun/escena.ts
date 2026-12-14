// La escena de faena la elige una sola función: de día o de noche según el
// tema, y la de «todo al día» de ese tema cuando el rol está al día. Las cuatro imágenes están registradas como
// aprobadas (arte/index.ts). El tema lo aplica el CSS: aquí se entregan las dos, la clara y la oscura, y la de día
// como respaldo por si una no carga.
import type { CSSProperties } from 'react';
import { ESCENAS, FONDOS } from '../arte';

export type Tema = 'light' | 'dark';

export function escenaPara(tema: Tema, alDia: boolean): string {
  if (tema === 'dark') return alDia ? ESCENAS.alDiaNoche : ESCENAS.noche;
  return alDia ? ESCENAS.alDia : ESCENAS.dia;
}

/** Las variables que lee v2.css. `--m2-escena-respaldo` es siempre la de día. */
export function estiloEscena(alDia: boolean): CSSProperties {
  return {
    '--m2-escena-claro': `url(${escenaPara('light', alDia)})`,
    '--m2-escena-oscuro': `url(${escenaPara('dark', alDia)})`,
    '--m2-escena-respaldo': `url(${ESCENAS.dia})`,
    // El fondo detrás de la ventana, con la protagonista a la derecha.
    '--m2-fondo-claro': `url(${alDia ? FONDOS.alDia : FONDOS.dia})`,
    '--m2-fondo-oscuro': `url(${alDia ? FONDOS.alDiaNoche : FONDOS.noche})`,
  } as CSSProperties;
}
