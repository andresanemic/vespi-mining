'use client';

// Vista pública de ?verificar=<id>: sin rol ni pestañas. Portado de VerificacionCertificado en
// V1/ReciboTresPasos.tsx y del texto de la V1 para certificados que la maqueta no guarda.
import { useEffect, useState } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import { buscarCertificado } from '@/lib/lab/v2/estado';
import { Cabecera } from './Marco';
import { estiloEscena } from './comun/escena';
import RegistroFirmas from './RegistroFirmas';
import { textoVigencia, vencimientoDe } from './formato';
import { useMaqueta } from './useMaqueta';
import { parseVerifyLink } from '@/lib/chain/credential';
import { cadena, visitCredential } from './comun/firmas';

const es = {
  titulo: 'Verificar un certificado', identificador: 'Identificador del certificado', verificar: 'Verificar',
  escribe: 'Escribe el identificador que aparece en el certificado. No necesitas una cuenta.', buscando: 'Buscando el certificado…',
  noEncontrado: 'No encontramos este certificado.',
  revisa: 'Revisa el identificador. Aquí aparecen los certificados que ya tienen sus tres firmas.', volver: 'Volver al ingreso',
  chain: { valid: 'Vigente en la cadena', revoked: 'Anulado en la cadena', none: 'Sin dato en la cadena', unreachable: 'No se pudo leer la cadena' },
  checking: 'Consultando el registro en Stellar…', retry: 'Volver a consultar',
  position: (n: number) => `Posición ${n} del registro de este emisor`,
  visit: 'El detalle del certificado vive en la visita que lo creó.',
};
const en: typeof es = {
  titulo: 'Verify a certificate', identificador: 'Certificate ID', verificar: 'Verify',
  escribe: 'Type the ID printed on the certificate. You do not need an account.', buscando: 'Looking for the certificate…',
  noEncontrado: 'We could not find this certificate.',
  revisa: 'Check the ID. Only certificates that already have their three signatures show up here.', volver: 'Back to sign-in',
  chain: { valid: 'Valid on chain', revoked: 'Revoked on chain', none: 'No record on chain', unreachable: 'Could not read the chain' },
  checking: 'Checking the registry on Stellar…', retry: 'Check again',
  position: (n: number) => `Position ${n} in this issuer’s registry`,
  visit: 'The certificate details are in the visit that created it.',
};
const COPY: Record<Lang, typeof es> = { es, en };
type ChainStatus = keyof typeof es.chain;

export default function Verificar({ id }: { id: string }) {
  const { estado, lista } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const [buscado, setBuscado] = useState(id === 'buscar' ? '' : id);
  const [attempt, setAttempt] = useState(0);
  const [lookup, setLookup] = useState<{ key: string; status: ChainStatus }>();
  // Acepta el identificador como lo lee la persona en su certificado («VM-003») o como viene en un enlace.
  const numero = buscado.trim().toUpperCase().match(/^(?:VM-?\s*)?(\d{1,4})$/)?.[1];
  const hallado = numero ? estado.recibos.find(r => r.numero === numero.padStart(3, '0')) : buscarCertificado(estado, buscado);
  // Una solicitud a la que le faltan firmas no es un certificado: en público solo se verifica lo validado.
  const recibo = hallado?.pasos[2].fecha ? hallado : undefined;
  const requestedId = numero ? 'certificado-' + numero.padStart(3, '0') : buscado.trim();
  const credential = lista && requestedId ? visitCredential(requestedId) : null;
  const link = lista && buscado === id ? parseVerifyLink(window.location.search) : null;
  const linked = Boolean(link?.issuer && link.index !== undefined);
  const issuer = linked ? link?.issuer : credential?.issuer;
  const index = linked ? link?.index : credential?.index;
  const local = !linked || (credential?.issuer === issuer && credential?.index === index);
  const number = /^certificado-(\d+)$/i.exec(requestedId)?.[1];
  const wrongPosition = linked && credential?.issuer === issuer && credential?.index !== index;
  const key = issuer && index !== undefined && !wrongPosition ? JSON.stringify([issuer, index, requestedId, attempt]) : '';
  const status = !key ? 'none' : lookup?.key === key ? lookup.status : undefined;
  useEffect(() => {
    if (!key || !issuer || index === undefined) return;
    let active = true;
    cadena().then(c => c.chainStatus(issuer, index, requestedId)).catch(() => 'unreachable' as const)
      .then(result => { if (active) setLookup({ key, status: result }); });
    return () => { active = false; };
  }, [key, issuer, index, requestedId]);
  const vence = recibo ? vencimientoDe(estado, recibo.id) : undefined;
  const offVisit = linked && (!local || !recibo);
  const registry = lista && (linked || recibo || number) && <div>
    {offVisit && <p><strong>{number ? 'VM-' + number : buscado}</strong></p>}
    <p role="status" data-chain-status={status ?? 'checking'} className={offVisit ? undefined : 'm2-nota'}>
      {offVisit ? <strong>{status ? t.chain[status] : t.checking}</strong> : status ? t.chain[status] : t.checking}
    </p>
    {index !== undefined && <p className="m2-nota">{t.position(index + 1)}</p>}
    {offVisit && <p className="m2-nota">{t.visit}</p>}
    {status === 'unreachable' && <button type="button" className="m2-texto" onClick={() => setAttempt(n => n + 1)}>{t.retry}</button>}
  </div>;
  return <div className="v-app m2 m2-publica m2-verificar" style={estiloEscena(false)} data-escena="protagonista" data-maqueta-lista={lista || undefined}>
    <Cabecera conPildora={false} />
    <div role="main" className="v-main m2-main">
      <div className="m2-tarjeta">
        <h1 data-titulo-seccion tabIndex={-1}>{t.titulo}</h1>
        {offVisit && registry}
        <form className="m2-formulario m2-verificar-buscar" onSubmit={evento => {
          evento.preventDefault();
          setBuscado(String(new FormData(evento.currentTarget).get('certificate') ?? '').trim());
          setAttempt(n => n + 1);
        }}>
          <label className="m2-campo"><span>{t.identificador}</span>
            <input name="certificate" placeholder="VM-001" autoComplete="off" inputMode="text" /></label>
          <button type="submit" className="mobile-action">{t.verificar}</button>
        </form>
        {!buscado.trim() ? <p className="m2-nota">{t.escribe}</p>
          : !lista ? <p className="m2-nota">{t.buscando}</p> : <>
          {!offVisit && registry}
          {offVisit ? null : recibo ? <>
          {/* La píldora dice la vigencia. Sin vigencia que decir no aparece: «Validado» ya lo dice el sello (el
              estado se repetía tres veces). */}
          {status !== 'revoked' && estado.calidad[recibo.id]?.estado !== 'anulada' && vence && <p className="v-pill" data-turno={textoVigencia(vence).estado === 'vigente' ? 'completo' : undefined}>{textoVigencia(vence, lang).texto}</p>}
          <RegistroFirmas recibo={recibo} publica chainRevoked={status === 'revoked'} />
        </> : <div className="m2-vacio">
          <p><strong>{t.noEncontrado}</strong></p>
          <p>{t.revisa}</p>
        </div>}</>}
        <p><a className="m2-texto" href="?">{t.volver}</a></p>
      </div>
    </div>
  </div>;
}
