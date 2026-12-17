'use client';

// Signing a step with the role's passkey, for the screens. This module calls the chain layer
// (src/lib/chain, browserChain) and never changes it: it builds the step receipt, has the role's wallet
// anchor it, and applies the step to the mock only once the network confirms. Each signature has a
// phase the sheet shows; a signature in flight is kept in the tab's record, so closing the sheet or
// reloading does not lose it: on return its state is read from the chain.
//
// The walk-through tests inject a simulated chain through window.__vespiCadenaPrueba (the same dependencies
// browserChain takes in its own tests). Without it, this is Stellar testnet. Only code already running in the
// page can set it, and that code could reach the visit anyway.
import { useSyncExternalStore } from 'react';
import { browserChain, type ChainDeps } from '@/lib/chain/config';
import { AnchorError, isPasskeyCancelled } from '@/lib/chain/anchor';
import { FaucetError } from '@/lib/chain/accounts';
import { buildStepReceipt } from '@/lib/chain/receipts';
import { loadVisit } from '@/lib/chain/visit';
import { MOCK_DATE } from '@/lib/chain/credential';
import { programaDe } from '@/lib/chain/catalog';
import { RegistrySyncError } from '@/lib/chain/registry';
import { kitWalletPort, WalletDeployError } from '@/lib/chain/wallet';
import type { Accion } from '@/lib/lab/v2/estado';
import type { Rol } from '@/lib/lab/three-step';
import {
  cargarFirmas, claveDe, guardarFirmas, INDICE_PASO, reiniciarFirmas,
  type FirmaAnclada, type FirmaEnCurso, type PasoCadena, type Previsto,
} from '@/lib/lab/v2/anclajes';
import { aplicarPasoFirmado, estadoActual } from '../useMaqueta';

/** Where a signature is. 'lista': nothing running (maybe with a problem to say). */
export type Fase = 'lista' | 'cuenta' | 'crear' | 'desplegar' | 'continuar' | 'firmar' | 'red' | 'anclado';
/** Why the step is open again; each one has its sentence and its way forward on the sheet. */
export type Problema = 'sin-passkeys' | 'grifo' | 'lectura' | 'cancelada' | 'despliegue' | 'no-confirmo' | 'rechazada' | 'red-cortada' | 'aplicar' | 'registry-busy' | 'registry-mismatch';
export type RegistryResult = 'issued' | 'seeded' | 'off-catalog' | 'revoked' | 'app-only';
export type EstadoFirma = { fase: Fase; problema?: Problema; desde?: number; tx?: string | null; result?: RegistryResult };

const LISTA: EstadoFirma = { fase: 'lista' };
const estados = new Map<string, EstadoFirma>();
const oyentes = new Set<() => void>();
let version = 0;
function poner(clave: string, estado: EstadoFirma) {
  estados.set(clave, estado);
  version++;
  oyentes.forEach(o => o());
}
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o); }; };

/** The phase of one step's signature, for the sheet. */
export function useFirma(clave: string | null): EstadoFirma {
  return useSyncExternalStore(suscribir, () => (clave && estados.get(clave)) || LISTA, () => LISTA);
}
/** The tab's signature record (anchored steps and those in flight), re-read when a signature moves. */
export function useRegistroFirmas() {
  const v = useSyncExternalStore(suscribir, () => version, () => -1);
  return v < 0 ? { enCurso: [], ancladas: [] } : cargarFirmas(sessionStorage);
}

// ── The chain ─────────────────────────────────────────────────────────────────────────────────────

type Cadena = Awaited<ReturnType<typeof browserChain>>;
let cadenaLista: Promise<Cadena> | null = null;
// The port tells the screen when the passkey made the wallet and when a signature left, so the sheet can say
// «creating your account» and «waiting for the network since …» at the right moment.
const alCrear = new Map<Rol, () => void>();
const alEnviar = new Map<string, () => void>();
export function cadena(): Promise<Cadena> {
  if (!cadenaLista) {
    const prueba = (window as unknown as { __vespiCadenaPrueba?: ChainDeps }).__vespiCadenaPrueba;
    const deps: ChainDeps = { ...prueba };
    const base = prueba?.makePort ?? kitWalletPort;
    // The real port keeps everything it has (invoke, for the crew_gate calls of validate and annul); only
    // create and signAnchor are wrapped, to hear when the passkey made the wallet and when a signature left.
    deps.makePort = (cfg, fee): ReturnType<NonNullable<ChainDeps['makePort']>> => {
      const port = base(cfg, fee);
      return {
        ...port,
        create: (rol, onCreated) => port.create(rol, w => { alCrear.get(rol)?.(); onCreated?.(w); }),
        signAnchor: (rol, w, hash, onSent) => port.signAnchor(rol, w, hash, tx => { alEnviar.get(hash)?.(); onSent?.(tx); }),
        ...(port.invoke && { invoke: (role, wallet, call, onSent) => port.invoke!(role, wallet, call, tx => {
          const issuer = call.args[0];
          if (issuer && 'address' in issuer) alEnviar.get(issuer.address)?.();
          onSent?.(tx);
        }) }),
      };
    };
    cadenaLista = browserChain(sessionStorage, deps);
    cadenaLista.catch(() => { cadenaLista = null; });
  }
  return cadenaLista;
}

export function passkeysDisponibles(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { PublicKeyCredential?: unknown }).PublicKeyCredential === 'function';
}

/** Whether this role already has its passkey in this visit (then the signature is one tap). */
export function tieneLlave(rol: Rol): boolean {
  try { return Boolean(loadVisit(sessionStorage).wallets[rol]); } catch { return false; }
}

// ── The record ────────────────────────────────────────────────────────────────────────────────────

function cambiarRegistro(cambio: (f: ReturnType<typeof cargarFirmas>) => ReturnType<typeof cargarFirmas>) {
  guardarFirmas(sessionStorage, cambio(cargarFirmas(sessionStorage)));
  version++;
}
const sinEntrada = (clave: string) => cambiarRegistro(f => ({ ...f, enCurso: f.enCurso.filter(e => e.clave !== clave) }));

/** The network confirmed: the step is applied with its signed clock, and the log keeps its transaction. */
function completar(e: FirmaEnCurso, tx: string | null, result?: RegistryResult) {
  const recibo = estadoActual().recibos.find(r => r.id === e.certificationId);
  const yaFirmado = Boolean(recibo?.pasos[INDICE_PASO[e.paso]].fecha);
  const error = yaFirmado ? null : aplicarPasoFirmado(e.accion, e.reloj);
  const anclada: FirmaAnclada = { certificationId: e.certificationId, paso: e.paso, rol: e.rol, signer: e.signer, hash: e.hash, tx, at: e.at };
  cambiarRegistro(f => ({
    enCurso: f.enCurso.filter(x => x.clave !== e.clave),
    ancladas: [...f.ancladas.filter(a => claveDe(a.certificationId, a.paso) !== e.clave), anclada],
  }));
  poner(e.clave, error ? { fase: 'lista', problema: 'aplicar' } : { fase: 'anclado', tx, result });
}

function registryProblem(error: unknown): Problema | null {
  if (error instanceof RegistrySyncError) return error.exit === 'retry' ? 'registry-busy' : 'registry-mismatch';
  if (error instanceof AnchorError && error.sent && (error.kind === 'timeout' || error.kind === 'network')) return 'red-cortada';
  return null;
}

/** What a failed anchoring means for the step. A sent signature whose outcome is unknown stays in the record. */
function fallo(e: FirmaEnCurso, error: unknown) {
  console.warn('[firma]', error);
  const kind = error instanceof AnchorError ? error.kind : null;
  const enviada = error instanceof AnchorError && error.sent;
  if (!enviada || kind === 'failed') sinEntrada(e.clave);
  const problema: Problema = (e.paso === 'validate' ? registryProblem(error) : null) ?? (kind === 'cancelled' ? 'cancelada' : kind === 'timeout' ? 'no-confirmo'
    : kind === 'network' ? (enviada ? 'red-cortada' : 'lectura') : kind === 'failed' ? (sinLlaveAqui(error) ? 'sin-passkeys' : 'rechazada')
    : isPasskeyCancelled(error) ? 'cancelada' : sinLlaveAqui(error) ? 'sin-passkeys' : 'lectura');
  poner(e.clave, { fase: 'lista', problema });
}

/** The browser refused to make or use a passkey here (no WebAuthn for this page): the way is the phone. */
function sinLlaveAqui(e: unknown): boolean {
  for (let cur = e, i = 0; cur && i < 8; cur = (cur as { cause?: unknown }).cause, i++) {
    const name = (cur as { name?: string }).name;
    if (name === 'SecurityError' || name === 'NotSupportedError') return true;
  }
  return false;
}

function problemaDeCuenta(error: unknown): Problema {
  console.warn('[firma]', error);
  if (isPasskeyCancelled(error)) return 'cancelada';
  if (sinLlaveAqui(error)) return 'sin-passkeys';
  if (error instanceof FaucetError) return 'grifo';
  if (error instanceof WalletDeployError) return error.kind === 'timeout' ? 'despliegue' : 'lectura';
  return 'lectura';
}

// ── Signing ───────────────────────────────────────────────────────────────────────────────────────

const enMarcha = new Set<string>();
const registryRunning = () => [...enMarcha].some(key => key.endsWith(':validate') || key.endsWith(':revoke'));

async function validate(c: Cadena, e: FirmaEnCurso, confirmedTx?: string | null) {
  const receipt = estadoActual().recibos.find(r => r.id === e.certificationId);
  const programa = receipt && programaDe(receipt.programa);
  if (!receipt || programa == null) throw new Error('The certification has no supported program');
  const outcome = await c.validateCertification({ certificationId: e.certificationId, equipo: receipt.equipo, programa });
  completar(e, outcome.tx ?? confirmedTx ?? null, outcome.kind === 'issued' ? 'issued' : outcome.reason);
}

/**
 * One tap on the sheet's button. The first signature of a role makes its passkey and its account and stops
 * at «tap to continue» (two taps in all); after that, one tap signs. The step advances only when the network
 * confirms the anchor.
 */
export async function firmarPaso(p: { rol: Rol; paso: PasoCadena; accion: Accion; previsto: Previsto }): Promise<void> {
  const clave = claveDe(p.previsto.certificationId, p.paso);
  if (enMarcha.has(clave)) return;
  if (p.paso === 'validate' && registryRunning()) { poner(clave, { fase: 'lista', problema: 'registry-busy' }); return; }
  if (!passkeysDisponibles()) { poner(clave, { fase: 'lista', problema: 'sin-passkeys' }); return; }
  enMarcha.add(clave);
  try {
    poner(clave, { fase: 'cuenta' });
    let c: Cadena;
    try {
      c = await cadena();
      await c.ensureFeeAccount();
    } catch (error) { poner(clave, { fase: 'lista', problema: problemaDeCuenta(error) }); return; }

    if (!tieneLlave(p.rol)) {
      poner(clave, { fase: 'crear' });
      alCrear.set(p.rol, () => poner(clave, { fase: 'desplegar' }));
      try { await c.ensureWallet(p.rol); }
      catch (error) { poner(clave, { fase: 'lista', problema: problemaDeCuenta(error) }); return; }
      finally { alCrear.delete(p.rol); }
      // The browser asks for a fresh tap before the passkey can sign.
      poner(clave, { fase: 'continuar' });
      return;
    }
    try { await c.ensureWallet(p.rol); }
    catch (error) { poner(clave, { fase: 'lista', problema: problemaDeCuenta(error) }); return; }

    const signer = loadVisit(sessionStorage).wallets[p.rol]!.contractId;
    const { hash } = buildStepReceipt({ step: p.paso, certificationId: p.previsto.certificationId, signer, at: p.paso === 'validate' ? MOCK_DATE : p.previsto.at });
    const entrada: FirmaEnCurso = { clave, rol: p.rol, paso: p.paso, certificationId: p.previsto.certificationId, at: p.previsto.at, signer, hash, reloj: p.previsto.reloj, accion: p.accion, desde: Date.now() };
    cambiarRegistro(f => ({ ...f, enCurso: [...f.enCurso.filter(x => x.clave !== clave), entrada] }));
    poner(clave, { fase: 'firmar' });
    const sent = () => {
      const desde = Date.now();
      cambiarRegistro(f => ({ ...f, enCurso: f.enCurso.map(x => x.clave === clave ? { ...x, desde } : x) }));
      poner(clave, { fase: 'red', desde });
    };
    alEnviar.set(hash, sent);
    if (p.paso === 'validate') alEnviar.set(signer, sent);
    try {
      if (p.paso === 'validate') await validate(c, entrada);
      else {
        if (p.paso === 'request') c.requestSecret(p.previsto.certificationId);
        const { tx } = await c.anchorReceipt(p.rol, hash);
        completar(entrada, tx);
      }
    } catch (error) { fallo(entrada, error); }
    finally { alEnviar.delete(hash); if (p.paso === 'validate') alEnviar.delete(signer); }
  } finally { enMarcha.delete(clave); }
}

let reconciliando: Promise<void> | null = null;
/**
 * On load, and when the sheet asks to check again: each signature in flight is read from the chain. Anchored:
 * the step is applied. Still within its 60 s: it is waited for, without the passkey. Never sent, or older than
 * 60 s and not anchored: the step is open again.
 */
export function reconciliar(): Promise<void> {
  if (reconciliando) return reconciliando;
  reconciliando = (async () => {
    const { enCurso } = cargarFirmas(sessionStorage);
    if (!enCurso.length) return;
    const c = await cadena();
    let r: Awaited<ReturnType<Cadena['reconcilePending']>>;
    try { r = await c.reconcilePending(); }
    catch { for (const e of enCurso) poner(e.clave, { fase: 'lista', problema: 'red-cortada' }); return; }
    for (const e of enCurso) {
      if (enMarcha.has(e.clave)) continue;
      const confirmada = r.confirmed.find(x => x.receiptHash === e.hash);
      if (e.paso === 'validate') {
        const anchored = confirmada || await c.isAnchored(e.signer, e.hash).catch(() => null);
        if (anchored) {
          if (registryRunning()) { poner(e.clave, { fase: 'lista', problema: 'red-cortada' }); continue; }
          enMarcha.add(e.clave);
          try { await validate(c, e, confirmada?.tx); } catch (error) { fallo(e, error); }
          finally { enMarcha.delete(e.clave); }
        } else if (anchored === null || r.waiting.some(x => x.receiptHash === e.hash)) {
          poner(e.clave, { fase: 'lista', problema: 'red-cortada' });
        } else {
          sinEntrada(e.clave);
          poner(e.clave, { fase: 'lista', problema: 'no-confirmo' });
        }
        continue;
      }
      if (confirmada) { completar(e, confirmada.tx); continue; }
      const espera = r.waiting.find(x => x.receiptHash === e.hash);
      if (espera?.hash) {
        poner(e.clave, { fase: 'red', desde: e.desde });
        enMarcha.add(e.clave);
        c.anchorReceipt(e.rol, e.hash).then(({ tx }) => completar(e, tx), error => fallo(e, error)).finally(() => enMarcha.delete(e.clave));
        continue;
      }
      // Not waiting in the visit: maybe it landed and its entry was already read, maybe it was never sent.
      const anclado = await c.isAnchored(e.signer, e.hash).catch(() => false);
      if (anclado) { completar(e, espera?.hash ?? null); continue; }
      sinEntrada(e.clave);
      poner(e.clave, r.reopened.some(x => x.receiptHash === e.hash && x.hash) ? { fase: 'lista', problema: 'no-confirmo' } : LISTA);
    }
  })().finally(() => { reconciliando = null; });
  return reconciliando;
}

/**
 * «Restart the tour»: the kit's records of this visit's passkeys and the visit itself go, and so does this
 * record. What was signed stays on the chain; the passkeys stay in the device.
 */
export async function reiniciarVisita(): Promise<void> {
  try { await (await cadena()).clearVisitStorage(); } catch {}
  reiniciarFirmas(sessionStorage);
  sessionStorage.removeItem(REVOCATION_NOTES);
  estados.clear();
  cadenaLista = null;
  version++;
  oyentes.forEach(o => o());
}

/** The anchored signature of a step in this visit, if any. */
export function ancladaDe(ancladas: FirmaAnclada[], certificationId: string, paso: PasoCadena): FirmaAnclada | undefined {
  return ancladas.find(a => a.certificationId === certificationId && a.paso === paso);
}

export function visitCredential(id: string) {
  if (typeof window === 'undefined') return null;
  const visit = loadVisit(sessionStorage);
  const credential = visit.credentials[id];
  const issuer = visit.wallets.jefatura?.contractId;
  return credential && issuer ? { ...credential, issuer } : null;
}

export const revocationKey = (id: string) => id + ':revoke';

const REVOCATION_NOTES = 'vespi-revocation-notes';
function revocationNotes(): Record<string, string> {
  try { return JSON.parse(sessionStorage.getItem(REVOCATION_NOTES) ?? '{}'); }
  catch { return {}; }
}

export function pendingRevocation(id: string) {
  return visitCredential(id) ? revocationNotes()[id] ?? null : null;
}

export async function revoke(id: string, reason: string, checkOnly: boolean, apply: () => boolean): Promise<void> {
  const key = revocationKey(id);
  if (enMarcha.has(key)) return;
  if (registryRunning()) { poner(key, { fase: 'lista', problema: 'registry-busy' }); return; }
  enMarcha.add(key);
  const credential = visitCredential(id);
  try {
    if (!credential) {
      poner(key, apply() ? { fase: 'anclado', result: 'app-only' } : { fase: 'lista', problema: 'aplicar' });
      return;
    }
    if (!checkOnly && !passkeysDisponibles()) { poner(key, { fase: 'lista', problema: 'sin-passkeys' }); return; }
    poner(key, { fase: 'cuenta' });
    const c = await cadena();
    if (checkOnly) {
      const status = await c.chainStatus(credential.issuer, credential.index, id);
      if (status !== 'revoked') {
        const pending = loadVisit(sessionStorage).pending.find(p => p.kind === 'revoke' && p.receiptHash === credential.receiptHash);
        if (status === 'unreachable' || (pending?.sentAt && Date.now() - pending.sentAt < c.config.confirmTimeoutMs)) {
          poner(key, { fase: 'lista', problema: 'red-cortada' });
        } else {
          poner(key, { fase: 'lista', problema: 'no-confirmo' });
        }
        return;
      }
    }
    poner(key, { fase: 'firmar' });
    alEnviar.set(credential.issuer, () => {
      sessionStorage.setItem(REVOCATION_NOTES, JSON.stringify({ ...revocationNotes(), [id]: reason }));
      poner(key, { fase: 'red', desde: Date.now() });
    });
    const result = await c.revokeCredential(id);
    if (!apply()) poner(key, { fase: 'lista', problema: 'aplicar' });
    else {
      const notes = revocationNotes();
      delete notes[id];
      sessionStorage.setItem(REVOCATION_NOTES, JSON.stringify(notes));
      if ('kind' in result) poner(key, { fase: 'anclado', result: 'app-only' });
      else poner(key, { fase: 'anclado', result: 'revoked', tx: result.tx });
    }
  } catch (error) {
    const problem = registryProblem(error) ?? (error instanceof AnchorError && error.kind === 'failed' ? 'rechazada' : problemaDeCuenta(error));
    poner(key, { fase: 'lista', problema: problem });
  } finally {
    if (credential) alEnviar.delete(credential.issuer);
    enMarcha.delete(key);
  }
}
