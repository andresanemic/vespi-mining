'use client';

// Vista pública de ?verificar=<id>: sin rol ni pestañas. Portado de VerificacionCertificado en
// V1/ReciboTresPasos.tsx y del texto de la V1 para certificados que la maqueta no guarda.
import { useState } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import { buscarCertificado } from '@/lib/lab/v2/estado';
import { Cabecera } from './Marco';
import { estiloEscena } from './comun/escena';
import RegistroFirmas from './RegistroFirmas';
import { textoVigencia, vencimientoDe } from './formato';
import { useMaqueta } from './useMaqueta';

const es = {
  titulo: 'Verificar un certificado', identificador: 'Identificador del certificado', verificar: 'Verificar',
  escribe: 'Escribe el identificador que aparece en el certificado. No necesitas una cuenta.', buscando: 'Buscando el certificado…',
  noEncontrado: 'No encontramos este certificado.',
  revisa: 'Revisa el identificador. Aquí aparecen los certificados que ya tienen sus tres firmas.', volver: 'Volver al ingreso',
};
const en: typeof es = {
  titulo: 'Verify a certificate', identificador: 'Certificate ID', verificar: 'Verify',
  escribe: 'Type the ID printed on the certificate. You do not need an account.', buscando: 'Looking for the certificate…',
  noEncontrado: 'We could not find this certificate.',
  revisa: 'Check the ID. Only certificates that already have their three signatures show up here.', volver: 'Back to sign-in',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Verificar({ id }: { id: string }) {
  const { estado, lista } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const [buscado, setBuscado] = useState(id === 'buscar' ? '' : id);
  const [texto, setTexto] = useState('');
  // Acepta el identificador como lo lee la persona en su certificado («VM-003») o como viene en un enlace.
  const numero = buscado.trim().toUpperCase().match(/^(?:VM-?\s*)?(\d{1,4})$/)?.[1];
  const hallado = numero ? estado.recibos.find(r => r.numero === numero.padStart(3, '0')) : buscarCertificado(estado, buscado);
  // Una solicitud a la que le faltan firmas no es un certificado: en público solo se verifica lo validado.
  const recibo = hallado?.pasos[2].fecha ? hallado : undefined;
  const vence = recibo ? vencimientoDe(estado, recibo.id) : undefined;
  return <div className="v-app m2 m2-publica m2-verificar" style={estiloEscena(false)} data-escena="protagonista" data-maqueta-lista={lista || undefined}>
    <Cabecera conPildora={false} />
    <div role="main" className="v-main m2-main">
      <div className="m2-tarjeta">
        <h1 data-titulo-seccion tabIndex={-1}>{t.titulo}</h1>
        <form className="m2-formulario m2-verificar-buscar" onSubmit={evento => { evento.preventDefault(); setBuscado(texto); }}>
          <label className="m2-campo"><span>{t.identificador}</span>
            <input value={texto} onChange={evento => setTexto(evento.target.value)} placeholder="VM-001" autoComplete="off" inputMode="text" /></label>
          <button type="submit" className="mobile-action">{t.verificar}</button>
        </form>
        {!buscado.trim() ? <p className="m2-nota">{t.escribe}</p>
          : !lista ? <p className="m2-nota">{t.buscando}</p> : recibo ? <>
          {/* La píldora dice la vigencia. Sin vigencia que decir no aparece: «Validado» ya lo dice el sello (el
              estado se repetía tres veces). */}
          {estado.calidad[recibo.id]?.estado !== 'anulada' && vence && <p className="v-pill" data-turno={textoVigencia(vence).estado === 'vigente' ? 'completo' : undefined}>{textoVigencia(vence, lang).texto}</p>}
          <RegistroFirmas recibo={recibo} publica />
        </> : <div className="m2-vacio">
          <p><strong>{t.noEncontrado}</strong></p>
          <p>{t.revisa}</p>
        </div>}
        <p><a className="m2-texto" href="?">{t.volver}</a></p>
      </div>
    </div>
  </div>;
}
