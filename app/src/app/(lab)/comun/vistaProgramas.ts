'use client';

// Cómo se muestran los cuatro programas: «en ruta», que es la vista por
// defecto, o «por tipo», sin orden entre ellos. Es una preferencia de quien mira, no un dato de la faena: se guarda en
// el navegador y no en el estado de la maqueta. La decisión final la toma la conversación con quien opera los programas.
import { useSyncExternalStore } from 'react';

export type VistaProgramas = 'ruta' | 'tipo';
const CLAVE = 'vespi-mineria-v2-programas';
const AVISO = 'vespi-mineria-v2-programas-cambio';

const leer = (): VistaProgramas => { try { return localStorage.getItem(CLAVE) === 'tipo' ? 'tipo' : 'ruta'; } catch { return 'ruta'; } };
function suscribir(avisar: () => void) {
  window.addEventListener('storage', avisar);
  window.addEventListener(AVISO, avisar);
  return () => { window.removeEventListener('storage', avisar); window.removeEventListener(AVISO, avisar); };
}

export function elegirVistaProgramas(vista: VistaProgramas) {
  try { localStorage.setItem(CLAVE, vista); } catch { /* sin almacenamiento, la vista vuelve a «en ruta» al recargar */ }
  window.dispatchEvent(new Event(AVISO));
}

/** En el servidor y en el primer pintado es siempre «en ruta»; después, lo que la persona eligió. */
export function useVistaProgramas(): VistaProgramas {
  return useSyncExternalStore(suscribir, leer, () => 'ruta');
}
