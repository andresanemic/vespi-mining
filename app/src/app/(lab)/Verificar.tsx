'use client';

// Vista pública de ?verificar=<id>: sin rol ni pestañas. Portado de VerificacionCertificado en
// V1/ReciboTresPasos.tsx y del texto de la V1 para certificados que la maqueta no guarda.
import { useState } from 'react';
import { buscarCertificado } from '@/lib/lab/v2/estado';
import { Cabecera } from './Marco';
import { estiloEscena } from './comun/escena';
import RegistroFirmas from './RegistroFirmas';
import { textoVigencia, vencimientoDe } from './formato';
import { useMaqueta } from './useMaqueta';

export default function Verificar({ id }: { id: string }) {
  const { estado, lista } = useMaqueta();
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
        <h1 data-titulo-seccion tabIndex={-1}>Verificar un certificado</h1>
        <form className="m2-formulario m2-verificar-buscar" onSubmit={evento => { evento.preventDefault(); setBuscado(texto); }}>
          <label className="m2-campo"><span>Identificador del certificado</span>
            <input value={texto} onChange={evento => setTexto(evento.target.value)} placeholder="VM-001" autoComplete="off" inputMode="text" /></label>
          <button type="submit" className="mobile-action">Verificar</button>
        </form>
        {!buscado.trim() ? <p className="m2-nota">Escribe el identificador que aparece en el certificado. No necesitas una cuenta.</p>
          : !lista ? <p className="m2-nota">Buscando el certificado…</p> : recibo ? <>
          {/* La píldora dice la vigencia. Sin vigencia que decir no aparece: «Validado» ya lo dice el sello (el
              estado se repetía tres veces). */}
          {estado.calidad[recibo.id]?.estado !== 'anulada' && vence && <p className="v-pill" data-turno={textoVigencia(vence).estado === 'vigente' ? 'completo' : undefined}>{textoVigencia(vence).texto}</p>}
          <RegistroFirmas recibo={recibo} publica />
        </> : <div className="m2-vacio">
          <p><strong>No encontramos este certificado.</strong></p>
          <p>Revisa el identificador. Aquí aparecen los certificados que ya tienen sus tres firmas.</p>
        </div>}
        <p><a className="m2-texto" href="?">Volver al ingreso</a></p>
      </div>
    </div>
  </div>;
}
