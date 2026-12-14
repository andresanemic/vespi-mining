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

const estados: EstadoDesvio[] = ['recibido', 'en revisión', 'cerrado'];
const textoDesvio = { recibido: 'Recibido', 'en revisión': 'En revisión', cerrado: 'Cerrado' } as const;

export function Mensajes() {
  const { estado, personaId, despachar } = useMaqueta();
  const [respondiendo, setRespondiendo] = useState<string | null>(null);
  const mensajes = estado.mensajes.filter(m => m.para === personaId);
  const mensaje = mensajes.find(m => m.id === respondiendo);
  const desvios = desviosVisibles({ rol: 'instructor', personaId }, estado);
  return <>
    <Titulo>Mensajes</Titulo>
    <section className="m2-seccion" aria-labelledby="m2-dudas">
      <h2 id="m2-dudas">Dudas</h2>
      {mensajes.length ? <ul className="v-filas">{[...mensajes].reverse().map(m => <li key={m.id} className="v-fila m2-mensaje">
        <p className="m2-nota">{nombre(m.de)} · {m.tipo === 'duda personal' ? 'Duda personal' : 'Duda operacional'} · {dia(m.fecha)}</p>
        <p>{m.texto}</p>
        {m.respuesta ? <p className="m2-respuesta"><strong>Tu respuesta:</strong> {m.respuesta}</p>
          : <button type="button" className="m2-texto" onClick={() => setRespondiendo(m.id)}>Responder</button>}
      </li>)}</ul> : <p className="v-vacio">No tienes mensajes.</p>}
    </section>
    <section className="m2-seccion" aria-labelledby="m2-desvios">
      <h2 id="m2-desvios">Desvíos reportados</h2>
      {desvios.length ? <ul className="v-filas">{desvios.map(d => <li key={d.id} className="v-fila m2-mensaje">
        <p className="m2-mensaje-titulo"><strong>{d.texto}</strong><small><span className="m2-junto">{nombre(d.operadorId)}</span> · <span className="m2-junto">{dia(d.fecha)}</span></small></p>
        <label className="m2-campo"><span>Estado del desvío</span>
          <select value={d.estado} onChange={e => despachar({ tipo: 'moverDesvio', id: d.id, estado: e.target.value as EstadoDesvio })}>
            {estados.filter((s, i) => s === d.estado || estados[i - 1] === d.estado).map(s => <option key={s} value={s}>{textoDesvio[s]}</option>)}
          </select></label>
      </li>)}</ul> : <p className="v-vacio">Tus alumnos no han reportado desvíos.</p>}
    </section>
    {mensaje && <Hoja titulo={'Responder a ' + nombre(mensaje.de)} animar onCerrar={() => setRespondiendo(null)}>
      <blockquote className="m2-cita">{mensaje.texto}</blockquote>
      <Formulario accion="Enviar respuesta" campos={[{ id: 'texto', etiqueta: 'Respuesta', multilinea: true, obligatorio: true, maximo: 500 }]}
        onGuardar={({ texto }) => { if (despachar({ tipo: 'responderMensaje', id: mensaje.id, texto })) setRespondiendo(null); }} />
    </Hoja>}
  </>;
}

export function Observaciones() {
  const { estado, personaId, despachar } = useMaqueta();
  const [nueva, setNueva] = useState(false);
  const propias = estado.observaciones.filter(o => o.instructorId === personaId);
  return <>
    <Titulo>Observaciones</Titulo>
    <button type="button" className="mobile-action" onClick={() => setNueva(true)}>Registrar observación</button>
    <ul className="v-filas">{[...propias].reverse().map(o => <li className="v-fila" key={o.id}>
      <FilaEstado marca={o.tipo === 'Alerta de entrenamiento' ? 'alerta' : 'pendiente'} texto={o.texto} nota={`${o.tipo} · ${dia(o.fecha)}`} />
    </li>)}</ul>
    {nueva && <Hoja titulo="Registrar observación" animar onCerrar={() => setNueva(false)}>
      <Formulario accion="Registrar" campos={[
        { id: 'clase', etiqueta: 'Tipo', opciones: ['Cambios', 'Nuevas ideas', 'Alerta de entrenamiento'], obligatorio: true },
        { id: 'texto', etiqueta: 'Observación', multilinea: true, obligatorio: true, maximo: 400 },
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
  return <>
    <Anuncios />
    <button type="button" className="mobile-action" onClick={() => setNuevo(true)}>Publicar anuncio</button>
    {nuevo && <Hoja titulo="Publicar anuncio" animar onCerrar={() => setNuevo(false)}>
      <Formulario accion="Publicar" campos={[
        { id: 'clase', etiqueta: 'Tipo', opciones: ['General', 'Seguridad'], obligatorio: true, ayuda: 'Un anuncio de seguridad le pide al operador confirmar la lectura.' },
        { id: 'destino', etiqueta: 'Para quién', opciones: Object.entries(destinos).map(([valor, d]) => ({ valor, texto: textoDestino(d) })), obligatorio: true },
        { id: 'texto', etiqueta: 'Anuncio', multilinea: true, obligatorio: true, maximo: 400 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'publicarAnuncio', clase: datos.clase as 'General', destino: destinos[datos.destino], texto: datos.texto })) setNuevo(false); }} />
    </Hoja>}
  </>;
}
