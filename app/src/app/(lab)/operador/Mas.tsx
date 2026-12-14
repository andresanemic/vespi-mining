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

const estadoDesvio = { recibido: 'Recibido', 'en revisión': 'En revisión', cerrado: 'Cerrado' } as const;

export function Escucha() {
  const { estado, personaId, despachar } = useMaqueta();
  const [hoja, setHoja] = useState<'duda' | 'desvio' | null>(null);
  const mensajes = estado.mensajes.filter(m => m.de === personaId);
  const desvios = estado.desvios.filter(d => d.operadorId === personaId);
  const sinVer = mensajes.some(m => m.respuesta && !m.vista);
  useEffect(() => { if (sinVer) despachar({ tipo: 'verRespuestas' }); }, [sinVer, despachar]);
  return <>
    <Titulo>Tu instructor te escucha</Titulo>
    <div className="m2-acciones">
      <button type="button" className="mobile-action" onClick={() => setHoja('duda')}>Escribir una duda</button>
      <button type="button" className="mobile-text-action" onClick={() => setHoja('desvio')}>Reportar un desvío</button>
    </div>
    <section className="m2-seccion" aria-labelledby="m2-mis-mensajes">
      <h2 id="m2-mis-mensajes">Mis mensajes</h2>
      {mensajes.length ? <ul className="v-filas">{mensajes.map(m => <li key={m.id} className="v-fila m2-mensaje">
        <p className="m2-nota">{m.tipo === 'duda personal' ? 'Duda personal' : 'Duda operacional'} · {dia(m.fecha)}</p>
        <p>{m.texto}</p>
        {m.respuesta ? <p className="m2-respuesta"><strong>{nombre(m.para)}:</strong> {m.respuesta}</p> : <p className="m2-etiqueta" data-tono="medio">Sin respuesta todavía</p>}
      </li>)}</ul> : <p className="v-vacio">No has escrito mensajes.</p>}
    </section>
    <section className="m2-seccion" aria-labelledby="m2-mis-desvios">
      <h2 id="m2-mis-desvios">Desvíos reportados</h2>
      {desvios.length ? <ul className="v-filas">{desvios.map(d => <li className="v-fila" key={d.id}>
        <FilaEstado marca={d.estado === 'cerrado' ? 'ok' : 'alerta'} texto={d.texto} nota={`${estadoDesvio[d.estado]} · ${dia(d.fecha)}`} />
      </li>)}</ul> : <p className="v-vacio">No has reportado desvíos.</p>}
    </section>
    {hoja === 'duda' && <Hoja titulo="Escribir una duda" animar onCerrar={() => setHoja(null)}>
      <Formulario accion="Enviar" campos={[
        { id: 'clase', etiqueta: 'Tipo', opciones: [{ valor: 'duda personal', texto: 'Duda personal' }, { valor: 'duda operacional', texto: 'Duda operacional' }], obligatorio: true },
        { id: 'texto', etiqueta: 'Mensaje', multilinea: true, obligatorio: true, maximo: 500 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'enviarMensaje', clase: datos.clase as 'duda personal', texto: datos.texto })) setHoja(null); }} />
    </Hoja>}
    {hoja === 'desvio' && <Hoja titulo="Reportar un desvío" animar onCerrar={() => setHoja(null)}>
      <p className="m2-nota">Describe qué viste y dónde. Tu instructor mueve el estado: recibido, en revisión o cerrado.</p>
      <Formulario accion="Enviar reporte" campos={[{ id: 'texto', etiqueta: 'Qué viste y dónde', multilinea: true, obligatorio: true, maximo: 500 }]}
        onGuardar={datos => { if (despachar({ tipo: 'reportarDesvio', texto: datos.texto })) setHoja(null); }} />
    </Hoja>}
  </>;
}

export function Anuncios() {
  const { estado, personaId, rol, despachar } = useMaqueta();
  const persona = buscarPersona(personaId);
  const anuncios = estado.anuncios.filter(a => rol !== 'operador' || (persona && paraPersona(a.destino, persona)));
  return <>
    <Titulo>Anuncios</Titulo>
    {anuncios.length ? <ul className="v-filas">{[...anuncios].reverse().map(a => {
      const leido = estado.lecturas[a.id]?.includes(personaId);
      return <li key={a.id} className="v-fila m2-mensaje">
        <p className="m2-etiqueta" data-tono={a.tipo === 'Seguridad' ? 'alerta' : 'neutro'}>{a.tipo}</p>
        <p>{a.texto}</p>
        <p className="m2-nota">{textoDestino(a.destino)} · {dia(a.fecha)}</p>
        {rol === 'operador' && a.tipo === 'Seguridad' && (leido ? <p className="m2-etiqueta" data-tono="ok">Lectura confirmada</p>
          : <button type="button" className="mobile-action" onClick={() => despachar({ tipo: 'confirmarLectura', id: a.id })}>Confirmar lectura</button>)}
      </li>;
    })}</ul> : <p className="v-vacio">No hay anuncios publicados.</p>}
  </>;
}
