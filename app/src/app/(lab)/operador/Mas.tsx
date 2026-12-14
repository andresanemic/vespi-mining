'use client';

// «Tu instructor te escucha» (dudas personales, duda operacional y reporte de desvío con su estado) y
// anuncios. Portado de V1/Comunicacion.tsx (BandejaMensajes, HojaMensaje) sobre la lógica V2.
import { useEffect, useState } from 'react';
import { paraPersona } from '@/lib/lab/v2/material';
import FilaEstado from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import Titulo from '../comun/Titulo';
import { dia, nombre, persona as buscarPersona, textoDestino } from '../formato';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

const estadoDesvio = { recibido: 'Recibido', 'en revisión': 'En revisión', cerrado: 'Cerrado' } as const;
const es = {
  estadoDesvio: estadoDesvio as Record<keyof typeof estadoDesvio, string>, titulo: 'Tu instructor te escucha', escribir: 'Escribir una duda', reportar: 'Reportar un desvío',
  misMensajes: 'Mis mensajes', personal: 'Duda personal', operacional: 'Duda operacional', sinRespuesta: 'Sin respuesta todavía', sinMensajes: 'No has escrito mensajes.',
  desvios: 'Desvíos reportados', sinDesvios: 'No has reportado desvíos.', enviar: 'Enviar', tipo: 'Tipo', mensaje: 'Mensaje',
  describe: 'Describe qué viste y dónde. Tu instructor mueve el estado: recibido, en revisión o cerrado.', enviarReporte: 'Enviar reporte', queViste: 'Qué viste y dónde',
  anuncios: 'Anuncios', confirmada: 'Lectura confirmada', confirmar: 'Confirmar lectura', sinAnuncios: 'No hay anuncios publicados.',
};
const en: typeof es = {
  estadoDesvio: { recibido: 'Received', 'en revisión': 'Under review', cerrado: 'Closed' }, titulo: 'Your instructor listens', escribir: 'Write a question', reportar: 'Report a deviation',
  misMensajes: 'My messages', personal: 'Personal question', operacional: 'Operational question', sinRespuesta: 'No answer yet', sinMensajes: 'You have not written any messages.',
  desvios: 'Reported deviations', sinDesvios: 'You have not reported any deviations.', enviar: 'Send', tipo: 'Type', mensaje: 'Message',
  describe: 'Describe what you saw and where. Your instructor moves its state: received, under review or closed.', enviarReporte: 'Send report', queViste: 'What you saw and where',
  anuncios: 'Announcements', confirmada: 'Reading confirmed', confirmar: 'Confirm reading', sinAnuncios: 'No announcements yet.',
};
const COPY: Record<Lang, typeof es> = { es, en };

export function Escucha() {
  const { estado, personaId, despachar } = useMaqueta();
  const [hoja, setHoja] = useState<'duda' | 'desvio' | null>(null);
  const mensajes = estado.mensajes.filter(m => m.de === personaId);
  const desvios = estado.desvios.filter(d => d.operadorId === personaId);
  const sinVer = mensajes.some(m => m.respuesta && !m.vista);
  const lang = useLang();
  const t = COPY[lang];
  useEffect(() => { if (sinVer) despachar({ tipo: 'verRespuestas' }); }, [sinVer, despachar]);
  return <>
    <Titulo>{t.titulo}</Titulo>
    <div className="m2-acciones">
      <button type="button" className="mobile-action" onClick={() => setHoja('duda')}>{t.escribir}</button>
      <button type="button" className="mobile-text-action" onClick={() => setHoja('desvio')}>{t.reportar}</button>
    </div>
    <section className="m2-seccion" aria-labelledby="m2-mis-mensajes">
      <h2 id="m2-mis-mensajes">{t.misMensajes}</h2>
      {mensajes.length ? <ul className="v-filas">{mensajes.map(m => <li key={m.id} className="v-fila m2-mensaje">
        <p className="m2-nota">{m.tipo === 'duda personal' ? t.personal : t.operacional} · {dia(m.fecha, lang)}</p>
        <p>{mensaje(m.texto, lang)}</p>
        {m.respuesta ? <p className="m2-respuesta"><strong>{nombre(m.para)}:</strong> {mensaje(m.respuesta, lang)}</p> : <p className="m2-etiqueta" data-tono="medio">{t.sinRespuesta}</p>}
      </li>)}</ul> : <p className="v-vacio">{t.sinMensajes}</p>}
    </section>
    <section className="m2-seccion" aria-labelledby="m2-mis-desvios">
      <h2 id="m2-mis-desvios">{t.desvios}</h2>
      {desvios.length ? <ul className="v-filas">{desvios.map(d => <li className="v-fila" key={d.id}>
        <FilaEstado marca={d.estado === 'cerrado' ? 'ok' : 'alerta'} texto={mensaje(d.texto, lang)} nota={`${t.estadoDesvio[d.estado]} · ${dia(d.fecha, lang)}`} />
      </li>)}</ul> : <p className="v-vacio">{t.sinDesvios}</p>}
    </section>
    {hoja === 'duda' && <Hoja titulo={t.escribir} animar onCerrar={() => setHoja(null)}>
      <Formulario accion={t.enviar} campos={[
        { id: 'clase', etiqueta: t.tipo, opciones: [{ valor: 'duda personal', texto: t.personal }, { valor: 'duda operacional', texto: t.operacional }], obligatorio: true },
        { id: 'texto', etiqueta: t.mensaje, multilinea: true, obligatorio: true, maximo: 500 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'enviarMensaje', clase: datos.clase as 'duda personal', texto: datos.texto })) setHoja(null); }} />
    </Hoja>}
    {hoja === 'desvio' && <Hoja titulo={t.reportar} animar onCerrar={() => setHoja(null)}>
      <p className="m2-nota">{t.describe}</p>
      <Formulario accion={t.enviarReporte} campos={[{ id: 'texto', etiqueta: t.queViste, multilinea: true, obligatorio: true, maximo: 500 }]}
        onGuardar={datos => { if (despachar({ tipo: 'reportarDesvio', texto: datos.texto })) setHoja(null); }} />
    </Hoja>}
  </>;
}

export function Anuncios() {
  const { estado, personaId, rol, despachar } = useMaqueta();
  const persona = buscarPersona(personaId);
  const anuncios = estado.anuncios.filter(a => rol !== 'operador' || (persona && paraPersona(a.destino, persona)));
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <Titulo>{t.anuncios}</Titulo>
    {anuncios.length ? <ul className="v-filas">{[...anuncios].reverse().map(a => {
      const leido = estado.lecturas[a.id]?.includes(personaId);
      return <li key={a.id} className="v-fila m2-mensaje">
        <p className="m2-etiqueta" data-tono={a.tipo === 'Seguridad' ? 'alerta' : 'neutro'}>{mensaje(a.tipo, lang)}</p>
        <p>{mensaje(a.texto, lang)}</p>
        <p className="m2-nota">{textoDestino(a.destino, lang)} · {dia(a.fecha, lang)}</p>
        {rol === 'operador' && a.tipo === 'Seguridad' && (leido ? <p className="m2-etiqueta" data-tono="ok">{t.confirmada}</p>
          : <button type="button" className="mobile-action" onClick={() => despachar({ tipo: 'confirmarLectura', id: a.id })}>{t.confirmar}</button>)}
      </li>;
    })}</ul> : <p className="v-vacio">{t.sinAnuncios}</p>}
  </>;
}
