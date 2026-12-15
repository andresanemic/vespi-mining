'use client';

// Revisión de calidad: «Lo que firmas será revisado», y ocurre. Toda
// certificación validada espera aquí hasta que la jefatura del área registra «Revisada» o «Anulada», con su motivo.
// Anular no borra nada: las tres firmas siguen a la vista y el historial suma quién anuló. En la empresa real revisa
// quien ella designe; en la maqueta lo hace la jefatura, que también puso la tercera firma, y la hoja lo dice.
import { useEffect, useRef, useState } from 'react';
import { estadoCalidad, porRevisar } from '@/lib/lab/v2/calidad';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { certificacionesDe } from '@/lib/lab/v2/senales';
import { siguienteRol, type Recibo } from '@/lib/lab/three-step';
import FilaEstado from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import RegistroFirmas from '../RegistroFirmas';
import { dia, nombre } from '../formato';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { pendingRevocation, revoke, revocationKey, useFirma, visitCredential } from './firmas';
import { sePuedeCerrar, SignatureControls } from './FirmaPasskey';
import AvisoDemo from './AvisoDemo';

const es = {
  calidad: 'Revisión de calidad', certificacionesDe: (quien: string) => <>Certificaciones de {quien}. </>, verTodas: 'Ver todas',
  nota: (programa: string, equipo: string, quien: string) => `${programa} · ${equipo} · certificó ${quien}`, sinRevisar: 'No hay certificados por revisar.',
  porValidar: 'Por validar', enRevision: 'En revisión de calidad', anulada: 'Anulada', revisada: 'Revisada', tituloInstructor: (quien: string) => <>Certificaciones de {quien}</>,
  recientes: 'Las de los últimos siete días.', todas: 'Todas las que ha certificado.', bandeja: 'Ver la bandeja completa', certificadoEl: ' · certificado el ',
  anular: 'Anular certificación', revisar: 'Revisar certificado', revisaQuien: 'Revisa quién firmó cada paso y registra el resultado.', firmas: 'Firmas',
  pasos: ['Solicitó', 'Certificó', 'Validó'], tuValidaste: 'Tú validaste este certificado.', registrar: 'Registrar como revisada', anularBoton: 'Anular',
  dejaDe: 'La autorización deja de estar vigente. Las tres firmas y esta anulación quedan en el historial.', motivo: 'Motivo', escribeMotivo: 'Escribe el motivo.',
  volver: 'Volver a la revisión',
  onlyApp: 'La anulación queda en la app. Este certificado no tiene una credencial en la cadena.',
  revokedApp: 'Anulado en la app. Este certificado no tiene una credencial en la cadena.',
  revokedChain: 'Anulado en la cadena. La prueba de este certificado ya no pasa.',
  done: 'Listo',
};
const en: typeof es = {
  calidad: 'Quality review', certificacionesDe: (quien: string) => <>Certifications by {quien}. </>, verTodas: 'See all',
  nota: (programa: string, equipo: string, quien: string) => `${programa} · ${equipo} · certified by ${quien}`, sinRevisar: 'There are no certificates to review.',
  porValidar: 'To validate', enRevision: 'In quality review', anulada: 'Revoked', revisada: 'Reviewed', tituloInstructor: (quien: string) => <>Certifications by {quien}</>,
  recientes: 'The ones from the last seven days.', todas: 'All the ones they have certified.', bandeja: 'See the whole tray', certificadoEl: ' · certified on ',
  anular: 'Revoke certification', revisar: 'Review certificate', revisaQuien: 'Check who signed each step and record the result.', firmas: 'Signatures',
  pasos: ['Requested', 'Certified', 'Validated'], tuValidaste: 'You validated this certificate.', registrar: 'Record as reviewed', anularBoton: 'Revoke',
  dejaDe: 'The authorization stops being valid. The three signatures and this revocation stay in the history.', motivo: 'Reason', escribeMotivo: 'Write the reason.',
  volver: 'Back to the review',
  onlyApp: 'Revocation is recorded in the app. This certificate has no credential on chain.',
  revokedApp: 'Revoked in the app. This certificate has no credential on chain.',
  revokedChain: 'Revoked on chain. This certificate’s proof no longer passes.',
  done: 'Done',
};
const COPY: Record<Lang, typeof es> = { es, en };

/** Bandeja de la jefatura. `instructorId` la acota a las certificaciones de un instructor (desde una señal). */
export function BandejaCalidad({ instructorId }: { instructorId?: string }) {
  const { estado, personaId, abrir } = useMaqueta();
  const todas = porRevisar(personaId, estado);
  const lista = instructorId ? todas.filter(r => r.pasos[1].personaId === instructorId) : todas;
  const lang = useLang();
  const t = COPY[lang];
  // Al llegar desde una señal, el foco va a esta bandeja: es lo que la señal nombró.
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (instructorId) titulo.current?.focus({ preventScroll: false }); }, [instructorId]);
  return <section className="v-bloque" aria-labelledby="m2-calidad-titulo">
    <h2 id="m2-calidad-titulo" ref={titulo} tabIndex={-1}>{t.calidad}</h2>
    {instructorId && <p className="m2-nota">{t.certificacionesDe(nombre(instructorId))}<button type="button" className="m2-texto" onClick={() => abrir(null)}>{t.verTodas}</button></p>}
    {lista.length ? <ul className="v-filas">{lista.map(r => <li className="v-fila" key={r.id}>
      <FilaEstado marca="neutra" texto={nombre(r.alumnoId)} nota={t.nota(r.programa, etiqueta('equipo', r.equipo, lang), nombre(r.pasos[1].personaId))}
        alTocar={() => abrir('revisar:' + r.id)} />
    </li>)}</ul> : <p className="v-vacio">{t.sinRevisar}</p>}
  </section>;
}

/** Las certificaciones de un instructor que una señal contó (recientes o todas), cada una con su estado y su lugar. */
export function BandejaInstructor({ instructorId, cuales }: { instructorId: string; cuales: 'recientes' | 'todas' }) {
  const { estado, personaId, abrir } = useMaqueta();
  const lista = certificacionesDe(instructorId, cuales, estado, FECHA_MAQUETA, { rol: 'jefatura', personaId });
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus({ preventScroll: false }); }, [instructorId, cuales]);
  const lang = useLang();
  const t = COPY[lang];
  const lugar = (r: Recibo) => siguienteRol(r) === 'jefatura' ? { texto: t.porValidar, destino: 'validar:' + r.id }
    : estadoCalidad(r.id, estado) === 'en-revision' ? { texto: t.enRevision, destino: 'revisar:' + r.id }
    : { texto: estadoCalidad(r.id, estado) === 'anulada' ? t.anulada : t.revisada, destino: 'certificado:' + r.id };
  // Un instructor de otra área, o uno sin certificaciones que mostrar, no abre bandeja: no hay nada suyo que esta jefatura vea.
  if (!lista.length) return null;
  return <section className="v-bloque" aria-labelledby="m2-bandeja-instructor" data-bandeja-instructor>
    <h2 id="m2-bandeja-instructor" ref={titulo} tabIndex={-1}>{t.tituloInstructor(nombre(instructorId))}</h2>
    <p className="m2-nota">{cuales === 'recientes' ? t.recientes : t.todas} <button type="button" className="m2-texto" onClick={() => abrir(null)}>{t.bandeja}</button></p>
    <ul className="v-filas">{lista.map(r => <li className="v-fila" key={r.id}>
      <FilaEstado marca="neutra" estado={lugar(r).texto} texto={nombre(r.alumnoId)}
        nota={<>{r.programa} · {etiqueta('equipo', r.equipo, lang)}{t.certificadoEl}<span className="m2-junto">{dia(r.pasos[1].fecha ?? '', lang)}</span></>} alTocar={() => abrir(lugar(r).destino)} />
    </li>)}</ul>
  </section>;
}

export function HojaRevision({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { estado, personaId, despachar, aMano, lista, setFirmando, seccion } = useMaqueta();
  const [anulando, setAnulando] = useState(false);
  const [reason, setReason] = useState('');
  const signature = useFirma(revocationKey(id));
  const busy = !sePuedeCerrar(signature.fase);
  useEffect(() => { setFirmando(busy); return () => setFirmando(false); }, [busy, setFirmando]);
  const close = useRef(onCerrar);
  useEffect(() => { close.current = onCerrar; }, [onCerrar]);
  useEffect(() => {
    if (signature.result !== 'app-only') return;
    const timer = window.setTimeout(() => close.current(), 1400);
    return () => window.clearTimeout(timer);
  }, [signature.result]);
  const lang = useLang();
  const t = COPY[lang];
  const recibo = estado.recibos.find(r => r.id === id);
  if (!recibo) return null;
  const enRevision = seccion === 'validar' && estadoCalidad(id, estado) === 'en-revision';
  const credential = lista && visitCredential(id);
  const pendingReason = enRevision && lista ? pendingRevocation(id) : null;
  const note = reason || pendingReason;
  const isRevoking = anulando || Boolean(pendingReason || signature.result);
  const needsCheck = signature.fase === 'lista' && !signature.problema && Boolean(pendingReason);
  const result = signature.result;
  const submit = (motivo: string) => {
    if (!enRevision) return;
    void revoke(id, motivo, needsCheck || signature.problema === 'red-cortada', () => despachar({
      tipo: 'revisarCalidad', reciboId: id, resultado: 'anulada', motivo,
      actor: { rol: 'jefatura', personaId },
    }));
  };
  return <Hoja titulo={isRevoking ? t.anular : t.revisar} ancho="amplio" animar={aMano} onCerrar={onCerrar} puedeCerrar={() => !busy}>
    {!isRevoking && <>
      <p>{t.revisaQuien}</p>
      <ul className="m2-firmas-revision" aria-label={t.firmas}>{recibo.pasos.map((paso, i) => <li key={paso.rol}>
        <span>{t.pasos[i]}</span><strong>{nombre(paso.personaId)}</strong><span className="m2-junto">{paso.fecha ? dia(paso.fecha, lang) : ''}</span>
      </li>)}</ul>
      {recibo.pasos[2].personaId === personaId && <p className="m2-nota">{t.tuValidaste}</p>}
      <RegistroFirmas recibo={recibo} accion={enRevision && <div className="m2-acciones">
        <button type="button" className="mobile-action" onClick={() => { if (despachar({ tipo: 'revisarCalidad', reciboId: id, resultado: 'revisada' })) onCerrar(); }}>{t.registrar}</button>
        <button type="button" className="mobile-text-action" onClick={() => setAnulando(true)}>{t.anularBoton}</button>
      </div>} />
    </>}
    {isRevoking && <>
      {result === 'revoked' || result === 'app-only' ? <>
        <p role="status">{result === 'revoked' ? t.revokedChain : t.revokedApp}</p>
        <button type="button" className="mobile-action" onClick={onCerrar}>{t.done}</button>
      </> : <>
        {credential && <AvisoDemo />}
        <p>{t.dejaDe}</p>
        {!credential && <p className="m2-nota">{t.onlyApp}</p>}
        {!note ? <>
          <Formulario accion={t.anular} campos={[{ id: 'motivo', etiqueta: t.motivo, multilinea: true, obligatorio: true, maximo: 400, validar: valor => valor.trim() ? undefined : t.escribeMotivo }]}
            onGuardar={({ motivo }) => { if (credential) setReason(motivo); else submit(motivo); }} />
          <button type="button" className="m2-texto" onClick={() => setAnulando(false)}>{t.volver}</button>
        </> : <>
          <p className="m2-nota"><strong>{t.motivo}</strong> {note}</p>
          <SignatureControls firma={needsCheck ? { ...signature, problema: 'red-cortada' } : signature}
            boton={t.anular} enabled={enRevision} onSign={() => submit(note)} />
        </>}
      </>}
    </>}
  </Hoja>;
}
