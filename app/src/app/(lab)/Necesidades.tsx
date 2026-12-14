'use client';

// Necesidades (Connect D1 y el acuerdo liviano de D2): publicar, «Me interesa» con nota, «Descartar»,
// elegir a una persona, escribir el acuerdo, confirmarlo o rechazarlo tal cual, cerrar con motivo. Sin chat.
// Un acuerdo confirmado no crea una certificación. Portado de V1/Descubrir.tsx:65-91
// (HojaNecesidad, DetalleNecesidad) sobre la lógica de src/lib/lab/v2/necesidades.ts.
import { CaretRight } from '@phosphor-icons/react';
import { Plus } from '@phosphor-icons/react';
import { useState } from 'react';
import { notasVisibles } from '@/lib/lab/v2/necesidades';
import { paraPersona } from '@/lib/lab/v2/material';
import type { Destino, Necesidad } from '@/lib/lab/v2/tipos';
import FilaEstado from './FilaEstado';
import Formulario from './Formulario';
import Hoja from './Hoja';
import Titulo from './comun/Titulo';
import { cuenta, dia, nombre, persona as buscarPersona, textoDestino } from './formato';
import { useMaqueta } from './useMaqueta';

const textoEstado: Record<Necesidad['estado'], string> = {
  abierta: 'Abierta', 'con interesados': 'Con interesados', acordada: 'Acordada', cerrada: 'Cerrada', vencida: 'Vencida',
};

function Detalle({ necesidad, onCerrar }: { necesidad: Necesidad; onCerrar: () => void }) {
  const { estado, personaId, despachar } = useMaqueta();
  const [modo, setModo] = useState<'ver' | 'interes' | 'elegir' | 'cerrar'>('ver');
  const [elegido, setElegido] = useState('');
  const propia = necesidad.duenoId === personaId;
  const notas = notasVisibles(necesidad, estado.intereses, personaId);
  const mio = estado.intereses.find(i => i.necesidadId === necesidad.id && i.personaId === personaId);
  const acuerdo = estado.acuerdos.findLast(a => a.necesidadId === necesidad.id);
  const enEspera = acuerdo?.estado === 'por confirmar' ? acuerdo : undefined;
  const activa = necesidad.estado === 'abierta' || necesidad.estado === 'con interesados';
  const titulo = modo === 'interes' ? 'Me interesa' : modo === 'elegir' ? 'Escribir el acuerdo' : modo === 'cerrar' ? 'Cerrar necesidad' : necesidad.titulo;

  return <Hoja titulo={titulo} animar onCerrar={onCerrar}>
    {modo === 'ver' && <>
      <p className="m2-etiqueta" data-tono={activa ? 'medio' : necesidad.estado === 'acordada' ? 'ok' : 'neutro'}>{textoEstado[necesidad.estado]}</p>
      {/* Lo que se pide primero; los datos, en una línea. Antes eran cuatro filas de rótulo y valor. */}
      <p className="m2-necesidad-texto">{necesidad.descripcion}</p>
      <p className="m2-nota">{propia ? '' : `Publicada por ${nombre(necesidad.duenoId)} · `}{necesidad.tema} · {textoDestino(necesidad.destino)} · vence el <span className="m2-junto">{dia(necesidad.vence)}</span></p>

      {acuerdo && <section className="m2-acuerdo" aria-label="Acuerdo">
        <h3>Acuerdo con {nombre(acuerdo.elegidoId)}</h3>
        <dl className="m2-datos-lista">
          <div><dt>Qué se hará</dt><dd>{acuerdo.que}</dd></div>
          <div><dt>Para cuándo</dt><dd>{dia(acuerdo.cuando)}</dd></div>
          <div><dt>Cómo se revisa</dt><dd>{acuerdo.revision}</dd></div>
          <div><dt>Estado</dt><dd>{acuerdo.estado === 'por confirmar' ? `Esperando a ${nombre(acuerdo.elegidoId)}` : acuerdo.estado === 'confirmado' ? 'Confirmado por las dos personas' : 'Rechazado'}</dd></div>
        </dl>
        <p className="m2-nota">Un acuerdo confirmado no crea una certificación.</p>
        {enEspera?.elegidoId === personaId && <div className="m2-acciones">
          <button type="button" className="mobile-action" onClick={() => despachar({ tipo: 'responderAcuerdo', id: necesidad.id, respuesta: 'confirmado' })}>Confirmar acuerdo</button>
          <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'responderAcuerdo', id: necesidad.id, respuesta: 'rechazado' })}>Rechazar acuerdo</button>
        </div>}
      </section>}

      {propia && notas.length > 0 && <section className="m2-seccion" aria-labelledby="m2-interesados">
        <h3 id="m2-interesados">{cuenta(notas.length, 'persona interesada', 'personas interesadas')}</h3>
        {/* Cada persona, una fila de la app: su nombre, su nota y, a la derecha, la acción de elegirla. */}
        <ul className="v-filas">{notas.map(n => <li key={n.personaId} className="v-fila m2-interesado">
          <p className="m2-interesado-texto"><strong>{nombre(n.personaId)}</strong><small>«{n.nota}»</small></p>
          {activa && !enEspera && !estado.acuerdos.some(a => a.necesidadId === necesidad.id && a.elegidoId === n.personaId && a.estado === 'rechazado') &&
            <button type="button" className="m2-texto" aria-label={'Elegir a ' + nombre(n.personaId).split(' ')[0]} onClick={() => { setElegido(n.personaId); setModo('elegir'); }}>Elegir<CaretRight aria-hidden="true" size={16} /></button>}
        </li>)}</ul>
      </section>}
      {!propia && mio && !mio.descartado && <p className="m2-nota">Mostraste interés: «{mio.nota}». Solo {nombre(necesidad.duenoId).split(' ')[0]} ve tu nota.</p>}
      {!propia && mio?.descartado && <p className="m2-nota">Descartaste esta necesidad.</p>}

      <div className="m2-acciones">
        {!propia && !mio && activa && !enEspera && <>
          <button type="button" className="mobile-action" onClick={() => setModo('interes')}>Me interesa</button>
          <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'descartar', id: necesidad.id })}>Descartar</button>
        </>}
        {propia && necesidad.estado !== 'cerrada' && necesidad.estado !== 'vencida' &&
          <button type="button" className="m2-texto" onClick={() => setModo('cerrar')}>Cerrar necesidad</button>}
      </div>
    </>}

    {modo === 'interes' && <Formulario accion="Enviar" campos={[
      { id: 'nota', etiqueta: 'Nota para ' + nombre(necesidad.duenoId).split(' ')[0], multilinea: true, obligatorio: true, maximo: 280, ayuda: 'Solo quien publicó la necesidad ve tu nota.' },
    ]} onGuardar={({ nota }) => { if (despachar({ tipo: 'mostrarInteres', id: necesidad.id, nota })) setModo('ver'); }} />}

    {modo === 'elegir' && <>
      <p>Escribe el acuerdo con {nombre(elegido)}. Lo confirma o lo rechaza tal cual; no hay chat.</p>
      <Formulario accion="Enviar acuerdo" campos={[
        { id: 'que', etiqueta: 'Qué se hará', multilinea: true, obligatorio: true, maximo: 280 },
        { id: 'cuando', etiqueta: 'Para cuándo', fecha: true, obligatorio: true },
        { id: 'revision', etiqueta: 'Cómo se revisa', obligatorio: true, maximo: 160 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'elegir', id: necesidad.id, elegidoId: elegido, que: datos.que, cuando: datos.cuando, revision: datos.revision })) setModo('ver'); }} />
    </>}

    {modo === 'cerrar' && <Formulario accion="Cerrar necesidad" campos={[
      { id: 'motivo', etiqueta: 'Motivo del cierre', opciones: ['Ya no la necesito', 'Se resolvió fuera de la app', 'Otro'], obligatorio: true },
    ]} onGuardar={({ motivo }) => { if (despachar({ tipo: 'cerrarNecesidad', id: necesidad.id, motivo })) setModo('ver'); }} />}
  </Hoja>;
}

function Publicar({ onCerrar }: { onCerrar: () => void }) {
  const { personaId, despachar } = useMaqueta();
  const persona = buscarPersona(personaId);
  const destinos: Record<string, Destino> = {
    grupo: { tipo: 'grupo', grupo: persona?.grupo ?? 1, area: persona?.area ?? 'Transporte' },
    area: { tipo: 'area', area: persona?.area ?? 'Transporte' },
    todos: { tipo: 'todos' },
  };
  return <Hoja titulo="Publicar necesidad" animar onCerrar={onCerrar}>
    <Formulario accion="Publicar necesidad" campos={[
      { id: 'titulo', etiqueta: 'Título', obligatorio: true, maximo: 100 },
      { id: 'descripcion', etiqueta: 'Descripción', multilinea: true, obligatorio: true, maximo: 320 },
      { id: 'tema', etiqueta: 'Equipo o tema', obligatorio: true, maximo: 80 },
      { id: 'destino', etiqueta: 'Visible para', obligatorio: true, opciones: [
        { valor: 'grupo', texto: textoDestino(destinos.grupo) }, { valor: 'area', texto: textoDestino(destinos.area) }, { valor: 'todos', texto: 'Todas las áreas' }] },
      { id: 'vence', etiqueta: 'Vence', fecha: true, obligatorio: true },
    ]} onGuardar={datos => {
      if (despachar({ tipo: 'publicarNecesidad', datos: { titulo: datos.titulo, descripcion: datos.descripcion, tema: datos.tema, destino: destinos[datos.destino], vence: datos.vence } })) onCerrar();
    }} />
  </Hoja>;
}

export default function Necesidades() {
  const { estado, personaId, detalle: enURL, abrir } = useMaqueta();
  const abierta = enURL === 'nueva-necesidad' ? 'nueva' : enURL?.startsWith('necesidad:') ? enURL.slice(10) : null;
  const setAbierta = (id: string | null) => abrir(id === null ? null : id === 'nueva' ? 'nueva-necesidad' : 'necesidad:' + id);
  const persona = buscarPersona(personaId);
  const visibles = estado.necesidades.filter(n => n.duenoId === personaId || (persona && paraPersona(n.destino, persona)));
  const propias = visibles.filter(n => n.duenoId === personaId);
  const otras = visibles.filter(n => n.duenoId !== personaId);
  const fila = (n: Necesidad) => {
    const interesados = notasVisibles(n, estado.intereses, n.duenoId).length;
    // En «Mis necesidades» no se repite el propio nombre; el estado se dice una vez, con su fecha.
    const propia = n.duenoId === personaId;
    const plazo = n.estado === 'vencida' ? `Venció el ${dia(n.vence)}` : n.estado === 'acordada' || n.estado === 'cerrada' ? textoEstado[n.estado] : `Vence el ${dia(n.vence)}`;
    const quien = propia ? (interesados ? cuenta(interesados, 'persona interesada', 'personas interesadas') : n.estado === 'abierta' ? 'Sin interesados todavía' : '') : nombre(n.duenoId);
    return <li className="v-fila" key={n.id}><FilaEstado marca="neutra" texto={n.titulo} nota={[quien, plazo].filter(Boolean).join(' · ')}
      alTocar={() => setAbierta(n.id)} /></li>;
  };
  const detalle = estado.necesidades.find(n => n.id === abierta);
  return <>
    <Titulo>Necesidades</Titulo>
    <button type="button" className="mobile-action" onClick={() => setAbierta('nueva')}><Plus size={20} aria-hidden="true" /> Publicar necesidad</button>
    <section className="m2-seccion" aria-labelledby="m2-mis-necesidades">
      <h2 id="m2-mis-necesidades">Mis necesidades</h2>
      {propias.length ? <ul className="v-filas">{propias.map(fila)}</ul> : <p className="v-vacio">No has publicado necesidades.</p>}
    </section>
    <section className="m2-seccion" aria-labelledby="m2-otras-necesidades">
      <h2 id="m2-otras-necesidades">Del área</h2>
      {otras.length ? <ul className="v-filas">{otras.map(fila)}</ul> : <p className="v-vacio">No hay necesidades abiertas para ti.</p>}
    </section>
    {abierta === 'nueva' && <Publicar onCerrar={() => setAbierta(null)} />}
    {detalle && <Detalle key={detalle.id} necesidad={detalle} onCerrar={() => setAbierta(null)} />}
  </>;
}
