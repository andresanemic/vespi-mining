'use client';

// Estado de la maqueta en la página: un solo reductor puro (src/lib/lab/v2/estado.ts) guardado en
// sessionStorage, y la URL (?rol=, ?seccion=, ?detalle=) llevada con history.pushState y popstate.
// Portado de V1/MineraLab.tsx (URL con ?seccion= y pushState) a un contexto propio.
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { useFeedback } from '@/app/app/shell/Feedback';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';
import { CLAVE_MAQUETA, estadoInicial, reducir, restaurar, serializar, type Accion } from '@/lib/lab/v2/estado';
import { aplicarFirmada } from '@/lib/lab/v2/anclajes';
import { SECCIONES } from '@/lib/lab/v2/rutas';
import { signingRole, viewRoleFromUrl, type ViewRole } from '@/lib/lab/v2/roles-vista';
import type { Rol } from '@/lib/lab/three-step';
import type { EstadoMaqueta } from '@/lib/lab/v2/tipos';

export type Ubicacion = { rol: ViewRole | null; seccion: string; detalle: string | null; verificar: string | null };

export const personaDeRol: Record<Rol, string> = { operador: 'alumno-1', instructor: 'instructor', jefatura: 'jefatura' };
export const nombreRol: Record<ViewRole, string> = { operador: 'Operador', instructor: 'Instructor', jefatura: 'Jefatura', contratista: 'Contratista', mandante: 'Mandante' };
// «Supervisor» for the jefatura is a proposal: the glossary does not name it yet.
export const NOMBRE_ROL: Record<Lang, Record<ViewRole, string>> = {
  es: nombreRol,
  en: { operador: 'Operator', instructor: 'Instructor', jefatura: 'Supervisor', contratista: 'Contractor', mandante: 'Principal' },
};
const AVISOS: Record<Lang, { sinRol: string; firmando: string }> = {
  es: { sinRol: 'Elige un rol para continuar.', firmando: 'Hay una firma en curso. Espera a que termine para cambiar de rol.' },
  en: { sinRol: 'Choose a role to continue.', firmando: 'A signature is in progress. Wait for it to finish before switching roles.' },
};

/** Una acción sin actor: lo pone el rol activo. Distributivo para conservar cada variante. */
export type AccionSinActor = Accion extends infer A ? A extends Accion ? Omit<A, 'actor'> & { actor?: Accion['actor'] } : never : never;

export type Maqueta = {
  estado: EstadoMaqueta;
  lista: boolean;
  rol: Rol | null;
  viewRole: ViewRole | null;
  personaId: string;
  seccion: string;
  detalle: string | null;
  verificar: string | null;
  /** true si la acción se aplicó; con error, avisa y deja la pantalla como estaba. */
  despachar(accion: AccionSinActor): boolean;
  cambiarRol(rol: ViewRole, section?: string, detail?: string): void;
  ir(seccion: string, detalle?: string | null): void;
  abrir(detalle: string | null): void;
  firmando: boolean;
  setFirmando(valor: boolean): void;
  /** Una hoja abierta por URL aparece quieta; solo anima la que se abre a mano. */
  aMano: boolean;
};

const Contexto = createContext<Maqueta | null>(null);
export const ProveedorMaqueta = Contexto.Provider;

export function useMaqueta(): Maqueta {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useMaqueta fuera de la maqueta');
  return valor;
}

function leerURL(search: string): Ubicacion {
  const params = new URLSearchParams(search);
  return {
    rol: viewRoleFromUrl(params.get('rol')),
    seccion: params.get('seccion') || 'inicio',
    detalle: params.get('detalle'),
    verificar: params.get('verificar'),
  };
}

function aURL({ rol, seccion, detalle, verificar }: Ubicacion) {
  const params = new URLSearchParams();
  if (verificar) params.set('verificar', verificar);
  if (rol) params.set('rol', rol);
  if (rol && seccion && seccion !== 'inicio') params.set('seccion', seccion);
  if (rol && detalle) params.set('detalle', detalle);
  const texto = params.toString();
  return window.location.pathname + (texto ? '?' + texto : '');
}

// Dos almacenes externos leídos con useSyncExternalStore, como MobileContributions.tsx:237-244:
// el estado guardado en sessionStorage y la URL. Así nada se copia al estado de React dentro de un efecto.
const oyentesEstado = new Set<() => void>();
let estadoGuardado: EstadoMaqueta | null = null;
const estadoServidor = estadoInicial();
function leerEstado(): EstadoMaqueta {
  if (!estadoGuardado) {
    let guardado: string | null = null;
    try { guardado = sessionStorage.getItem(CLAVE_MAQUETA); } catch {}
    estadoGuardado = restaurar(guardado);
  }
  return estadoGuardado;
}
function escribirEstado(nuevo: EstadoMaqueta) {
  estadoGuardado = nuevo;
  try { sessionStorage.setItem(CLAVE_MAQUETA, serializar(nuevo)); } catch {}
  oyentesEstado.forEach(oyente => oyente());
}
const suscribirEstado = (oyente: () => void) => { oyentesEstado.add(oyente); return () => { oyentesEstado.delete(oyente); }; };

/** The mock's state as stored now, for code outside React (the signatures that confirm in the background). */
export const estadoActual = (): EstadoMaqueta => leerEstado();
/** Applies a step whose signature the network confirmed, with the clock it was signed with. Returns the error, if any. */
export function aplicarPasoFirmado(accion: Accion, reloj: number): string | null {
  const { estado, error } = aplicarFirmada(leerEstado(), accion, reloj);
  if (error) return error;
  escribirEstado(estado);
  return null;
}

// ── La dirección y el historial ───────────────────────────────────────────────────────────────────────────────
// Cerrar una hoja es una sola operación. Cada entrada que
// escribe la app lleva su identificador en `history.state` (Next.js conserva los campos propios). Una hoja cerrada
// deja su entrada marcada: si Atrás o Adelante vuelven a ella, o a una entrada que sumó un visor incrustado, la app
// no la reabre y corrige la dirección. Mientras corre el Atrás de un cierre, lo que se pida después espera a que
// termine: así ese Atrás nunca saca a la hoja siguiente.
const oyentesURL = new Set<() => void>();
const avisar = () => oyentesURL.forEach(oyente => oyente());
let porMano = false;
let etiquetada = false;
let contador = 0;
const nuevaEntrada = () => Date.now().toString(36) + '.' + (++contador).toString(36);
const entradaActual = (): string | null => (window.history.state as { m2?: string } | null)?.m2 ?? null;
const detalleEnURL = () => new URLSearchParams(window.location.search).get('detalle');
const CLAVE_CERRADAS = 'vespi-mineria-v2-hojas-cerradas';
let cerradas: Set<string> | null = null;
function hojasCerradas(): Set<string> {
  if (!cerradas) {
    try { cerradas = new Set(JSON.parse(sessionStorage.getItem(CLAVE_CERRADAS) ?? '[]') as string[]); } catch { cerradas = new Set(); }
  }
  return cerradas;
}
function marcarCerrada(entrada: string | null) {
  if (!entrada) return;
  const lista = hojasCerradas();
  lista.add(entrada);
  try { sessionStorage.setItem(CLAVE_CERRADAS, JSON.stringify([...lista].slice(-60))); } catch {}
}
/** La dirección muestra una hoja que ya se cerró, o una que dejó una entrada ajena (el visor de un documento). */
function muerta(): boolean {
  if (!detalleEnURL()) return false;
  const entrada = entradaActual();
  return entrada === null ? etiquetada : hojasCerradas().has(entrada);
}
/** La hoja a la vista: la entrada en que se abrió y si se abrió encima de una pantalla sin hoja (entonces cerrarla
 * es volver atrás). */
let vigente: { entrada: string; apilada: boolean } | null = null;
let retroceso = 0;
let enEspera: (() => void) | null = null;

function escribir(url: string, reemplazar: boolean): string {
  // Se conservan los campos de Next.js: sin `__NA`, su router recarga la página al volver a esta entrada. La primera
  // entrada se marca antes de que Next.js envuelva `pushState` y `replaceState`, así que se copian aquí.
  const anterior = (window.history.state ?? {}) as Record<string, unknown>;
  const estado = { ...('__NA' in anterior ? { __NA: anterior.__NA, __PRIVATE_NEXTJS_INTERNALS_TREE: anterior.__PRIVATE_NEXTJS_INTERNALS_TREE } : {}), m2: nuevaEntrada() };
  if (reemplazar) window.history.replaceState(estado, '', url);
  else window.history.pushState(estado, '', url);
  return estado.m2;
}
function sinDetalle() {
  const params = new URLSearchParams(window.location.search);
  params.delete('detalle');
  const texto = params.toString();
  return window.location.pathname + (texto ? '?' + texto : '');
}
function reparar() { if (muerta()) escribir(sinDetalle(), true); }
function registrarVigente() {
  const entrada = entradaActual();
  if (!detalleEnURL() || muerta() || !entrada) { vigente = null; return; }
  if (vigente?.entrada !== entrada) vigente = { entrada, apilada: false };
}
function terminarRetroceso() {
  window.clearTimeout(retroceso);
  retroceso = 0;
  reparar();
  registrarVigente();
  const siguiente = enEspera;
  enEspera = null;
  if (siguiente) siguiente(); else avisar();
}
/** Lo que se pide mientras corre el Atrás de un cierre espera a que termine; si se piden varias, vale la última. */
function cuandoSePueda(accion: () => void) {
  if (retroceso) enEspera = accion; else accion();
}
function alVolver() {
  porMano = false;
  // Salir de una hoja con Atrás también la cierra: Adelante no la reabre.
  if (vigente && entradaActual() !== vigente.entrada) { marcarCerrada(vigente.entrada); vigente = null; }
  if (retroceso) { terminarRetroceso(); return; }
  reparar();
  registrarVigente();
  avisar();
}
function suscribirURL(oyente: () => void) {
  if (!etiquetada) {
    // La primera entrada llega sin identificador: se le pone uno, y una hoja abierta por URL queda a la vista.
    if (entradaActual() === null) escribir(window.location.pathname + window.location.search, true);
    etiquetada = true;
    registrarVigente();
  }
  oyentesURL.add(oyente);
  if (oyentesURL.size === 1) window.addEventListener('popstate', alVolver);
  return () => { oyentesURL.delete(oyente); if (!oyentesURL.size) window.removeEventListener('popstate', alVolver); };
}
const leerURLActual = () => window.location.search + (muerta() ? '#muerta' : '') + (porMano ? '#mano' : '');
/** Ir a otra pantalla o rol: una entrada nueva. La hoja a la vista se cierra al salir de su pantalla. */
function irA(url: string) {
  cuandoSePueda(() => {
    if (vigente) { marcarCerrada(vigente.entrada); vigente = null; }
    porMano = true;
    if (url !== window.location.pathname + window.location.search || muerta()) {
      const entrada = escribir(url, false);
      if (new URL(url, window.location.href).searchParams.get('detalle')) vigente = { entrada, apilada: false };
    }
    avisar();
  });
}
/** Abrir una hoja a mano sobre la pantalla actual; si ya había otra, la reemplaza en la misma entrada. */
function abrirHoja(url: string) {
  cuandoSePueda(() => {
    porMano = true;
    if (vigente) {
      marcarCerrada(vigente.entrada);
      vigente = { entrada: escribir(url, true), apilada: vigente.apilada };
    } else vigente = { entrada: escribir(url, false), apilada: true };
    avisar();
  });
}
/** Cerrar la hoja a la vista. Desaparece en el acto; el historial se pone al día detrás. Llamarlo dos veces es una. */
function cerrarHoja() {
  if (!vigente) {
    if (detalleEnURL() && !muerta()) { marcarCerrada(entradaActual()); reparar(); avisar(); }
    return;
  }
  const { entrada, apilada } = vigente;
  vigente = null;
  marcarCerrada(entrada);
  if (apilada && !retroceso) {
    // Si el Atrás no llega (lo tomó un visor incrustado), se termina igual.
    retroceso = window.setTimeout(terminarRetroceso, 700);
    window.history.back();
  } else reparar();
  avisar();
}
const nada = () => () => {};

export function useEstadoMaqueta(inicial: Ubicacion): Maqueta {
  const notificar = useFeedback();
  const lang = useLang();
  const estado = useSyncExternalStore(suscribirEstado, leerEstado, () => estadoServidor);
  const lista = useSyncExternalStore(nada, () => true, () => false);
  const instantanea = useSyncExternalStore(suscribirURL, leerURLActual, () => null);
  const ubicacion = useMemo(() => {
    if (instantanea === null) return inicial;
    const leida = leerURL(instantanea.replace(/#.*$/, ''));
    return instantanea.includes('#muerta') ? { ...leida, detalle: null } : leida;
  }, [instantanea, inicial]);
  const aMano = instantanea?.endsWith('#mano') ?? false;
  const [firmando, setFirmando] = useState(false);

  const viewRole = ubicacion.rol;
  const rol = signingRole(viewRole);
  const seccion = viewRole && !SECCIONES[viewRole].includes(ubicacion.seccion) ? 'inicio' : ubicacion.seccion;
  const personaId = rol ? personaDeRol[rol] : '';

  const despachar = useCallback<Maqueta['despachar']>(accion => {
    const actor = accion.actor ?? (rol ? { rol, personaId: personaDeRol[rol] } : null);
    if (!actor) { notificar?.(AVISOS[lang].sinRol); return false; }
    const resultado = reducir(leerEstado(), { ...accion, actor } as Accion);
    // The logic keeps its errors in Spanish; the notice shows them in the visitor's language.
    if (resultado.error) { notificar?.(mensaje(resultado.error, lang)); return false; }
    escribirEstado(resultado.estado);
    return true;
  }, [rol, notificar, lang]);

  const cambiarRol = useCallback((nuevo: ViewRole, section = 'inicio', detail: string | null = null) => {
    if (firmando) { notificar?.(AVISOS[lang].firmando); return; }
    irA(aURL({ rol: nuevo, seccion: SECCIONES[nuevo].includes(section) ? section : 'inicio', detalle: detail, verificar: null }));
  }, [firmando, notificar, lang]);

  const ir = useCallback((seccion: string, detalle: string | null = null) => {
    irA(aURL({ ...ubicacion, seccion, detalle, verificar: null }));
  }, [ubicacion]);

  // Una hoja se abre sobre la pantalla desde la que se pidió.
  const abrir = useCallback((detalle: string | null) => {
    if (detalle === null) cerrarHoja();
    else abrirHoja(aURL({ ...ubicacion, detalle }));
  }, [ubicacion]);

  return useMemo(() => ({
    estado, lista, rol, viewRole, personaId, seccion, detalle: ubicacion.detalle, verificar: ubicacion.verificar,
    despachar, cambiarRol, ir, abrir, firmando, setFirmando, aMano,
  }), [estado, lista, rol, viewRole, personaId, seccion, ubicacion, despachar, cambiarRol, ir, abrir, firmando, aMano]);
}

/** «reiniciar» no lleva rol propio: lo hace quien recorre. */
export function useReiniciar() {
  const { despachar, rol } = useMaqueta();
  return () => despachar({ tipo: 'reiniciar', actor: { rol: rol ?? 'operador', personaId: personaDeRol[rol ?? 'operador'] } });
}
