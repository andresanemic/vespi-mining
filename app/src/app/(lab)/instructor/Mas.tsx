'use client';

// Más del instructor: mensajes de «Tu instructor te escucha» con respuesta, desvíos con su estado
// (recibido, en revisión, cerrado), observaciones con tipo y anuncios. Portado de
// V1/Comunicacion.tsx (BandejaMensajes, DetalleMensaje, HojaAnuncio) sobre la lógica V2.
import { desviosVisibles } from '@/lib/lab/v2/permisos';
import { useState } from 'react';
import type { Destino, EstadoDesvio, Observacion } from '@/lib/lab/v2/tipos';
import Titulo from '../comun/Titulo';
import FilaEstado from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import { Anuncios } from '../operador/Mas';
import { dia, nombre, persona as buscarPersona, textoDestino } from '../formato';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje as traducir } from '@/lib/lab/v2/mensajes';

const estados: EstadoDesvio[] = ['recibido', 'en revisión', 'cerrado'];
const textoDesvio = { recibido: 'Recibido', 'en revisión': 'En revisión', cerrado: 'Cerrado' } as const;
const TIPOS_OBSERVACION = ['Cambios', 'Nuevas ideas', 'Alerta de entrenamiento'];
const TIPOS_ANUNCIO = ['General', 'Seguridad'];
const es = {
  textoDesvio: textoDesvio as Record<EstadoDesvio, string>, mensajes: 'Mensajes', dudas: 'Dudas', personal: 'Duda personal', operacional: 'Duda operacional',
  tuRespuesta: 'Tu respuesta:', responder: 'Responder', sinMensajes: 'No tienes mensajes.', desvios: 'Desvíos reportados', estadoDesvio: 'Estado del desvío',
  sinDesvios: 'Tus alumnos no han reportado desvíos.', responderA: (quien: string) => 'Responder a ' + quien, enviarRespuesta: 'Enviar respuesta', respuesta: 'Respuesta',
  observaciones: 'Observaciones', registrarObservacion: 'Registrar observación', registrar: 'Registrar', tipo: 'Tipo', tiposObservacion: TIPOS_OBSERVACION,
  observacion: 'Observación', publicarAnuncio: 'Publicar anuncio', publicar: 'Publicar', tiposAnuncio: TIPOS_ANUNCIO,
  ayudaSeguridad: 'Un anuncio de seguridad le pide al operador confirmar la lectura.', paraQuien: 'Para quién', anuncio: 'Anuncio',
};
const en: typeof es = {
  textoDesvio: { recibido: 'Received', 'en revisión': 'Under review', cerrado: 'Closed' }, mensajes: 'Messages', dudas: 'Questions', personal: 'Personal question',
  operacional: 'Operational question', tuRespuesta: 'Your answer:', responder: 'Answer', sinMensajes: 'You have no messages.', desvios: 'Reported deviations',
  estadoDesvio: 'Deviation status', sinDesvios: 'Your trainees have not reported any deviations.', responderA: (quien: string) => 'Answer ' + quien,
  enviarRespuesta: 'Send answer', respuesta: 'Answer', observaciones: 'Observations', registrarObservacion: 'Record an observation', registrar: 'Record', tipo: 'Type',
  tiposObservacion: ['Changes', 'New ideas', 'Training alert'], observacion: 'Observation', publicarAnuncio: 'Post an announcement', publicar: 'Post',
  tiposAnuncio: ['General', 'Safety'], ayudaSeguridad: 'A safety announcement asks the operator to confirm reading it.', paraQuien: 'For whom', anuncio: 'Announcement',
};
const COPY: Record<Lang, typeof es> = { es, en };

export function Mensajes() {
  const { estado, personaId, despachar } = useMaqueta();
  const [respondiendo, setRespondiendo] = useState<string | null>(null);
  const mensajes = estado.mensajes.filter(m => m.para === personaId);
  const mensaje = mensajes.find(m => m.id === respondiendo);
  const desvios = desviosVisibles({ rol: 'instructor', personaId }, estado);
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <Titulo>{t.mensajes}</Titulo>
    <section className="m2-seccion" aria-labelledby="m2-dudas">
      <h2 id="m2-dudas">{t.dudas}</h2>
      {mensajes.length ? <ul className="v-filas">{[...mensajes].reverse().map(m => <li key={m.id} className="v-fila m2-mensaje">
        <p className="m2-nota">{nombre(m.de)} · {m.tipo === 'duda personal' ? t.personal : t.operacional} · {dia(m.fecha, lang)}</p>
        <p>{traducir(m.texto, lang)}</p>
        {m.respuesta ? <p className="m2-respuesta"><strong>{t.tuRespuesta}</strong> {traducir(m.respuesta, lang)}</p>
          : <button type="button" className="m2-texto" onClick={() => setRespondiendo(m.id)}>{t.responder}</button>}
      </li>)}</ul> : <p className="v-vacio">{t.sinMensajes}</p>}
    </section>
    <section className="m2-seccion" aria-labelledby="m2-desvios">
      <h2 id="m2-desvios">{t.desvios}</h2>
      {desvios.length ? <ul className="v-filas">{desvios.map(d => <li key={d.id} className="v-fila m2-mensaje">
        <p className="m2-mensaje-titulo"><strong>{traducir(d.texto, lang)}</strong><small><span className="m2-junto">{nombre(d.operadorId)}</span> · <span className="m2-junto">{dia(d.fecha, lang)}</span></small></p>
        <label className="m2-campo"><span>{t.estadoDesvio}</span>
          <select value={d.estado} onChange={e => despachar({ tipo: 'moverDesvio', id: d.id, estado: e.target.value as EstadoDesvio })}>
            {estados.filter((s, i) => s === d.estado || estados[i - 1] === d.estado).map(s => <option key={s} value={s}>{t.textoDesvio[s]}</option>)}
          </select></label>
      </li>)}</ul> : <p className="v-vacio">{t.sinDesvios}</p>}
    </section>
    {mensaje && <Hoja titulo={t.responderA(nombre(mensaje.de))} animar onCerrar={() => setRespondiendo(null)}>
      <blockquote className="m2-cita">{traducir(mensaje.texto, lang)}</blockquote>
      <Formulario accion={t.enviarRespuesta} campos={[{ id: 'texto', etiqueta: t.respuesta, multilinea: true, obligatorio: true, maximo: 500 }]}
        onGuardar={({ texto }) => { if (despachar({ tipo: 'responderMensaje', id: mensaje.id, texto })) setRespondiendo(null); }} />
    </Hoja>}
  </>;
}

export function Observaciones() {
  const { estado, personaId, despachar } = useMaqueta();
  const [nueva, setNueva] = useState(false);
  const propias = estado.observaciones.filter(o => o.instructorId === personaId);
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <Titulo>{t.observaciones}</Titulo>
    <button type="button" className="mobile-action" onClick={() => setNueva(true)}>{t.registrarObservacion}</button>
    <ul className="v-filas">{[...propias].reverse().map(o => <li className="v-fila" key={o.id}>
      <FilaEstado marca={o.tipo === 'Alerta de entrenamiento' ? 'alerta' : 'pendiente'} texto={traducir(o.texto, lang)} nota={`${t.tiposObservacion[TIPOS_OBSERVACION.indexOf(o.tipo)] ?? o.tipo} · ${dia(o.fecha, lang)}`} />
    </li>)}</ul>
    {nueva && <Hoja titulo={t.registrarObservacion} animar onCerrar={() => setNueva(false)}>
      <Formulario accion={t.registrar} campos={[
        { id: 'clase', etiqueta: t.tipo, opciones: TIPOS_OBSERVACION.map((valor, i) => ({ valor, texto: t.tiposObservacion[i] })), obligatorio: true },
        { id: 'texto', etiqueta: t.observacion, multilinea: true, obligatorio: true, maximo: 400 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'registrarObservacion', clase: datos.clase as Observacion['tipo'], texto: datos.texto })) setNueva(false); }} />
    </Hoja>}
  </>;
}

/** Anuncios con publicación, para instructor y jefatura. */
export function AnunciosConPublicar() {
  const { personaId, despachar } = useMaqueta();
  const [nuevo, setNuevo] = useState(false);
  const area = buscarPersona(personaId)?.area ?? 'Transporte';
  const destinos: Record<string, Destino> = { area: { tipo: 'area', area }, todos: { tipo: 'todos' },
    'grupo-1': { tipo: 'grupo', grupo: 1, area }, 'grupo-2': { tipo: 'grupo', grupo: 2, area }, 'grupo-3': { tipo: 'grupo', grupo: 3, area }, 'grupo-4': { tipo: 'grupo', grupo: 4, area } };
  const lang = useLang();
  const t = COPY[lang];
  return <>
    <Anuncios />
    <button type="button" className="mobile-action" onClick={() => setNuevo(true)}>{t.publicarAnuncio}</button>
    {nuevo && <Hoja titulo={t.publicarAnuncio} animar onCerrar={() => setNuevo(false)}>
      <Formulario accion={t.publicar} campos={[
        { id: 'clase', etiqueta: t.tipo, opciones: TIPOS_ANUNCIO.map((valor, i) => ({ valor, texto: t.tiposAnuncio[i] })), obligatorio: true, ayuda: t.ayudaSeguridad },
        { id: 'destino', etiqueta: t.paraQuien, opciones: Object.entries(destinos).map(([valor, d]) => ({ valor, texto: textoDestino(d, lang) })), obligatorio: true },
        { id: 'texto', etiqueta: t.anuncio, multilinea: true, obligatorio: true, maximo: 400 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'publicarAnuncio', clase: datos.clase as 'General', destino: destinos[datos.destino], texto: datos.texto })) setNuevo(false); }} />
    </Hoja>}
  </>;
}
