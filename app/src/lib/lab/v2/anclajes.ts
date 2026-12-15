// The signatures of the visit on Stellar, as the screens see them. A step of the mock (request, certify,
// validate) is signed with the role's passkey wallet: its receipt names the certification and the date the
// reducer will give the step, and the step is applied only once the network confirms the anchor, with that
// same clock. The record lives in the tab's sessionStorage, next to the visit: the signatures in flight (so a
// reload can reconcile them from the chain) and the anchored ones (so the signature log links each step to
// its own transaction). It holds no key and no personal data: hashes, wallet addresses and transaction ids.
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { reducir, type Accion } from './estado.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { FECHA_MAQUETA } from './datos.ts';
// @ts-expect-error Node runs the lab tests directly from TypeScript.
import { siguienteRol } from '../three-step.ts';
import type { Recibo, Rol } from '../three-step';
import type { EstadoMaqueta } from './tipos';

export type PasoCadena = 'request' | 'certify' | 'validate';
export const INDICE_PASO: Record<PasoCadena, 0 | 1 | 2> = { request: 0, certify: 1, validate: 2 };
export const ROL_DE_PASO: Record<PasoCadena, Rol> = { request: 'operador', certify: 'instructor', validate: 'jefatura' };

export type Previsto = { certificationId: string; at: string; reloj: number };

/** What the step will be once applied: the certification it signs and its date, computed without changing the state. */
export function preverPaso(estado: EstadoMaqueta, accion: Accion, paso: PasoCadena): Previsto | { error: string } {
  const { estado: despues, error } = reducir(estado, accion);
  if (error) return { error };
  const indice = INDICE_PASO[paso];
  const recibo: Recibo | undefined = paso === 'request'
    ? despues.recibos.find((r: Recibo) => !estado.recibos.some((x: Recibo) => x.id === r.id) || r.id === reemplazado(estado, despues))
    : despues.recibos.find((r: Recibo) => 'reciboId' in accion && r.id === accion.reciboId);
  const at = recibo?.pasos[indice].fecha;
  if (!recibo || !at) return { error: 'La acción no está disponible.' };
  return { certificationId: recibo.id, at, reloj: estado.reloj };
}
// A renewal over an open request does not create a certification: it keeps the open one.
const reemplazado = (antes: EstadoMaqueta, despues: EstadoMaqueta) =>
  Object.keys(despues.reemplazos).find(id => antes.reemplazos[id] !== despues.reemplazos[id]);

/**
 * Applies a signed step with the clock it was signed with, so the certification and its date are the ones
 * the anchored receipt names. The clock never goes back: it ends past both the signed one and the current
 * one. If another request took the signed number meanwhile, the step is applied on the current clock.
 */
export function aplicarFirmada(estado: EstadoMaqueta, accion: Accion, reloj: number): { estado: EstadoMaqueta; error: string | null } {
  const numero = 'certificado-' + String(100 + reloj).padStart(3, '0');
  const ocupado = accion.tipo !== 'certificar' && accion.tipo !== 'validar' && reloj !== estado.reloj && estado.recibos.some(r => r.id === numero);
  const base = ocupado ? estado : { ...estado, reloj };
  const r = reducir(base, accion);
  if (r.error) return { estado, error: r.error };
  return { estado: { ...r.estado, reloj: Math.max(estado.reloj, base.reloj) + 1 }, error: null };
}

// ── The record ───────────────────────────────────────────────────────────────────────────────────────

export const CLAVE_FIRMAS = 'vespi-mining-firmas-1';

export type FirmaEnCurso = {
  clave: string; rol: Rol; paso: PasoCadena; certificationId: string; at: string; signer: string; hash: string;
  reloj: number; accion: Accion; desde: number;
};
export type FirmaAnclada = { certificationId: string; paso: PasoCadena; rol: Rol; signer: string; hash: string; tx: string | null; at: string };
export type Firmas = { enCurso: FirmaEnCurso[]; ancladas: FirmaAnclada[] };
export type AlmacenFirmas = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

export const firmasVacias = (): Firmas => ({ enCurso: [], ancladas: [] });
export const claveDe = (certificationId: string, paso: PasoCadena) => certificationId + ':' + paso;

const ROLES = ['operador', 'instructor', 'jefatura'];
const PASOS = ['request', 'certify', 'validate'];
const esTexto = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const comunes = (o: Record<string, unknown>) => esTexto(o.certificationId) && PASOS.includes(o.paso as string) &&
  ROLES.includes(o.rol as string) && esTexto(o.signer) && esTexto(o.hash) && esTexto(o.at);
const enCursoValida = (v: unknown) => esObjeto(v) && comunes(v) && esTexto(v.clave) && Number.isSafeInteger(v.reloj) &&
  Number.isFinite(v.desde) && esObjeto(v.accion) && esTexto((v.accion as Record<string, unknown>).tipo);
const ancladaValida = (v: unknown) => esObjeto(v) && comunes(v) && (v.tx === null || esTexto(v.tx));

/** The record of this tab; empty if there is none, and discarded if its shape is unknown. */
export function cargarFirmas(almacen: AlmacenFirmas): Firmas {
  let crudo: string | null;
  try { crudo = almacen.getItem(CLAVE_FIRMAS); } catch { return firmasVacias(); }
  if (crudo === null) return firmasVacias();
  try {
    const o = JSON.parse(crudo);
    if (esObjeto(o) && Array.isArray(o.enCurso) && Array.isArray(o.ancladas) && o.enCurso.every(enCursoValida) && o.ancladas.every(ancladaValida)) {
      return { enCurso: o.enCurso as FirmaEnCurso[], ancladas: o.ancladas as FirmaAnclada[] };
    }
  } catch {}
  try { almacen.removeItem(CLAVE_FIRMAS); } catch {}
  return firmasVacias();
}

export function guardarFirmas(almacen: AlmacenFirmas, firmas: Firmas): void {
  try { almacen.setItem(CLAVE_FIRMAS, JSON.stringify(firmas)); } catch {}
}

export function reiniciarFirmas(almacen: AlmacenFirmas): void {
  try { almacen.removeItem(CLAVE_FIRMAS); } catch {}
}

/** A step dated before the mock's day belongs to the seeded history: its signature is a demo signature. */
export function esSembrado(fecha: string | undefined): boolean {
  return Boolean(fecha) && Date.parse(fecha!) < Date.parse(FECHA_MAQUETA);
}

/**
 * What's next after the last step this visit signed, said on the Home of the role that signed it: the role
 * whose turn it is now, while the certification waits for that role and nothing else has happened in the tour
 * since. Null when there is nothing to say.
 */
export function queSigue(estado: EstadoMaqueta, ancladas: FirmaAnclada[], rol: Rol): { rol: Rol; paso: PasoCadena; at: string; reciboId: string } | null {
  const ultima = ancladas[ancladas.length - 1];
  if (!ultima || ultima.rol !== rol) return null;
  // Said right after the signature: once anything else happens in the tour, the Home goes back to its own next step.
  const relojFirmado = Math.round((Date.parse(ultima.at) - Date.parse(FECHA_MAQUETA)) / 60_000);
  if (estado.reloj > relojFirmado + 1) return null;
  const recibo = estado.recibos.find(r => r.id === ultima.certificationId);
  if (!recibo || estado.cierres.some(c => c.reciboId === recibo.id)) return null;
  const sigue: Rol | null = siguienteRol(recibo);
  if (!sigue || sigue === rol) return null;
  return { rol: sigue, paso: ultima.paso, at: ultima.at, reciboId: recibo.id };
}
