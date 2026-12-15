'use client';

// Validar: la bandeja de certificados que esperan la tercera firma. Cada uno se abre con lo certificado y
// sus dos firmas a pedido; se valida con «Firmar» (el sello solo aquí) o se devuelve con comentario.
import { useState } from 'react';
import { siguienteRol } from '@/lib/lab/three-step';
import { buscarCertificado } from '@/lib/lab/v2/estado';
import Ayuda from '../comun/Ayuda';
import { BandejaCalidad, BandejaInstructor } from '../comun/RevisionCalidad';
import Titulo from '../comun/Titulo';
import FilaEstado from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import RegistroFirmas from '../RegistroFirmas';
import RevisarFirma from '../RevisarFirma';
import { conHora, dia, fraseFirma, nombre, persona as buscarPersona, resultadoDe } from '../formato';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';

const es = {
  validar: 'Validar', firmar: 'Firmar', operador: 'Operador', programa: 'Programa', equipo: 'Equipo', resultado: 'Resultado', certifico: 'Certificó',
  sobre: 'Es la tercera y última firma. Con ella la autorización queda vigente por doce meses.', quienVe: 'Ven esta firma la persona evaluada, su instructor y tú.',
  devolverAl: 'Devolver al instructor', devolverCon: 'Devolver con comentario', devolver: 'Devolver', queCorregir: 'Qué debe corregir el instructor',
  porValidar: 'Por validar', certificadoDesde: ' · certificado desde el ', sinPorValidar: 'No hay certificados por validar.',
};
const en: typeof es = {
  validar: 'Validate', firmar: 'Sign', operador: 'Operator', programa: 'Program', equipo: 'Equipment', resultado: 'Result', certifico: 'Certified by',
  sobre: 'It is the third and last signature. With it the authorization stays valid for twelve months.', quienVe: 'The person evaluated, their instructor and you see this signature.',
  devolverAl: 'Return to the instructor', devolverCon: 'Return with a comment', devolver: 'Return', queCorregir: 'What the instructor must correct',
  porValidar: 'To validate', certificadoDesde: ' · certified since ', sinPorValidar: 'There are no certificates to validate.',
};
const COPY: Record<Lang, typeof es> = { es, en };

export function HojaValidar({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { estado, despachar, abrir, aMano } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const [modo, setModo] = useState<'ver' | 'firmar' | 'devolver'>('ver');
  const recibo = buscarCertificado(estado, id);
  if (!recibo) return null;
  if (modo === 'firmar') return <RevisarFirma titulo={t.validar} frase={fraseFirma(recibo, 'jefatura', lang)} boton={t.firmar}
    datos={[
      { etiqueta: t.operador, valor: nombre(recibo.alumnoId) },
      { etiqueta: t.programa, valor: recibo.programa },
      { etiqueta: t.equipo, valor: etiqueta('equipo', recibo.equipo, lang) },
      { etiqueta: t.resultado, valor: resultadoDe(estado, recibo, lang) },
      { etiqueta: t.certifico, valor: <>{nombre(recibo.pasos[1].personaId)} · <span className="m2-junto">{conHora(recibo.pasos[1].fecha ?? '', lang)}</span></> },
    ]}
    sobre={t.sobre}
    quienVe={t.quienVe}
    anclaje={{ rol: 'jefatura', paso: 'validate', accion: { tipo: 'validar', reciboId: recibo.id } }}
    onCerrar={() => { if (!siguienteRol(buscarCertificado(estado, id) ?? recibo)) abrir('sellado:' + recibo.id); else setModo('ver'); }} />;
  return <Hoja titulo={modo === 'devolver' ? t.devolverAl : nombre(recibo.alumnoId)} ancho="amplio" animar={aMano} onCerrar={onCerrar}>
    {modo === 'ver' && <RegistroFirmas recibo={recibo} accion={siguienteRol(recibo) === 'jefatura' && <div className="m2-acciones">
      <button type="button" className="mobile-action" onClick={() => setModo('firmar')}>{t.validar}</button>
      <button type="button" className="mobile-text-action" onClick={() => setModo('devolver')}>{t.devolverCon}</button>
    </div>} />}
    {modo === 'devolver' && <Formulario accion={t.devolver} campos={[
      { id: 'comentario', etiqueta: t.queCorregir, multilinea: true, obligatorio: true, maximo: 400 },
    ]} onGuardar={({ comentario }) => { if (despachar({ tipo: 'devolver', reciboId: recibo.id, comentario })) onCerrar(); }} />}
  </Hoja>;
}

export default function Validar() {
  const { estado, personaId, abrir, detalle } = useMaqueta();
  const area = buscarPersona(personaId)?.area;
  const bandeja = estado.recibos.filter(r => siguienteRol(r) === 'jefatura' && buscarPersona(r.alumnoId)?.area === area &&
    !estado.cierres.some(c => c.reciboId === r.id));
  const desdeSenal = detalle?.startsWith('calidad:') ? detalle.slice(8) : undefined;
  // Desde una señal sobre un instructor: sus certificaciones, las que la frase contó. Se guarda: abrir una fila cambia `detalle`.
  const [deInstructor, setDeInstructor] = useState<{ id: string; cuales: 'recientes' | 'todas' } | null>(null);
  const pedido = detalle?.match(/^certificaciones:(.+):(recientes|todas)$/);
  if (pedido && (deInstructor?.id !== pedido[1] || deInstructor.cuales !== pedido[2])) setDeInstructor({ id: pedido[1], cuales: pedido[2] as 'recientes' | 'todas' });
  if (detalle === null && deInstructor) setDeInstructor(null);
  const calidad = <BandejaCalidad instructorId={desdeSenal} />;
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <Titulo ayuda={<Ayuda clave="validar" />}>{t.validar}</Titulo>
    {deInstructor && <BandejaInstructor instructorId={deInstructor.id} cuales={deInstructor.cuales} />}
    {desdeSenal && calidad}
    <section className="v-bloque" aria-labelledby="m2-esperan-firma">
    <h2 id="m2-esperan-firma">{t.porValidar}</h2>
    {bandeja.length ? <ul className="v-filas">{bandeja.map(r => <li className="v-fila" key={r.id} data-turno="me-toca">
      <FilaEstado marca="neutra" texto={nombre(r.alumnoId)} nota={<>{r.programa} · {etiqueta('equipo', r.equipo, lang)}{t.certificadoDesde}<span className="m2-junto">{dia(r.pasos[1].fecha ?? '', lang)}</span></>} alTocar={() => abrir('validar:' + r.id)} />
    </li>)}</ul> : <p className="v-vacio">{t.sinPorValidar}</p>}
    </section>
    {!desdeSenal && calidad}
  </>;
}
