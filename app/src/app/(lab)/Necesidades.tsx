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
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

const textoEstado: Record<Necesidad['estado'], string> = {
  abierta: 'Abierta', 'con interesados': 'Con interesados', acordada: 'Acordada', cerrada: 'Cerrada', vencida: 'Vencida',
};
const MOTIVOS = ['Ya no la necesito', 'Se resolvió fuera de la app', 'Otro'];
const es = {
  estado: textoEstado, meInteresa: 'Me interesa', escribirAcuerdo: 'Escribir el acuerdo', cerrar: 'Cerrar necesidad',
  publicadaPor: (quien: string) => `Publicada por ${quien} · `, venceEl: ' · vence el ', acuerdo: 'Acuerdo', acuerdoCon: (quien: string) => <>Acuerdo con {quien}</>,
  que: 'Qué se hará', cuando: 'Para cuándo', revision: 'Cómo se revisa', estadoRotulo: 'Estado', esperando: (quien: string) => `Esperando a ${quien}`,
  confirmado: 'Confirmado por las dos personas', rechazado: 'Rechazado', noCrea: 'Un acuerdo confirmado no crea una certificación.',
  confirmar: 'Confirmar acuerdo', rechazar: 'Rechazar acuerdo', interesada: 'persona interesada', interesadas: 'personas interesadas',
  elegirA: (quien: string) => 'Elegir a ' + quien, elegir: 'Elegir',
  mostraste: (nota: string, quien: string) => <>Mostraste interés: «{nota}». Solo {quien} ve tu nota.</>, descartaste: 'Descartaste esta necesidad.',
  descartar: 'Descartar', enviar: 'Enviar', notaPara: (quien: string) => 'Nota para ' + quien, soloQuien: 'Solo quien publicó la necesidad ve tu nota.',
  escribeCon: (quien: string) => <>Escribe el acuerdo con {quien}. Lo confirma o lo rechaza tal cual; no hay chat.</>, enviarAcuerdo: 'Enviar acuerdo',
  motivo: 'Motivo del cierre', motivos: MOTIVOS, publicar: 'Publicar necesidad', tituloCampo: 'Título', descripcion: 'Descripción', equipoTema: 'Equipo o tema',
  visible: 'Visible para', todas: 'Todas las áreas', vence: 'Vence', vencio: (fecha: string) => `Venció el ${fecha}`, venceFecha: (fecha: string) => `Vence el ${fecha}`,
  sinInteresados: 'Sin interesados todavía', titulo: 'Necesidades', mias: 'Mis necesidades', sinMias: 'No has publicado necesidades.', delArea: 'Del área',
  sinOtras: 'No hay necesidades abiertas para ti.',
};
const en: typeof es = {
  estado: { abierta: 'Open', 'con interesados': 'With people interested', acordada: 'Agreed', cerrada: 'Closed', vencida: 'Expired' },
  meInteresa: 'I’m interested', escribirAcuerdo: 'Write the agreement', cerrar: 'Close need',
  publicadaPor: (quien: string) => `Posted by ${quien} · `, venceEl: ' · expires on ', acuerdo: 'Agreement', acuerdoCon: (quien: string) => <>Agreement with {quien}</>,
  que: 'What will be done', cuando: 'By when', revision: 'How it is checked', estadoRotulo: 'Status', esperando: (quien: string) => `Waiting for ${quien}`,
  confirmado: 'Confirmed by both people', rechazado: 'Declined', noCrea: 'A confirmed agreement does not create a certification.',
  confirmar: 'Confirm agreement', rechazar: 'Decline agreement', interesada: 'person interested', interesadas: 'people interested',
  elegirA: (quien: string) => 'Choose ' + quien, elegir: 'Choose',
  mostraste: (nota: string, quien: string) => <>You showed interest: “{nota}”. Only {quien} sees your note.</>, descartaste: 'You dismissed this need.',
  descartar: 'Dismiss', enviar: 'Send', notaPara: (quien: string) => 'Note for ' + quien, soloQuien: 'Only the person who posted the need sees your note.',
  escribeCon: (quien: string) => <>Write the agreement with {quien}. They confirm or decline it as written; there is no chat.</>, enviarAcuerdo: 'Send agreement',
  motivo: 'Reason for closing', motivos: ['I no longer need it', 'It was solved outside the app', 'Other'], publicar: 'Post a need', tituloCampo: 'Title',
  descripcion: 'Description', equipoTema: 'Equipment or topic',
  visible: 'Visible to', todas: 'All areas', vence: 'Expires', vencio: (fecha: string) => `Expired on ${fecha}`, venceFecha: (fecha: string) => `Expires on ${fecha}`,
  sinInteresados: 'No one interested yet', titulo: 'Needs', mias: 'My needs', sinMias: 'You have not posted any needs.', delArea: 'From the area',
  sinOtras: 'There are no open needs for you.',
};
const COPY: Record<Lang, typeof es> = { es, en };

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
  const lang = useLang();
  const t = COPY[lang];
  const m = (texto: string) => mensaje(texto, lang);
  const titulo = modo === 'interes' ? t.meInteresa : modo === 'elegir' ? t.escribirAcuerdo : modo === 'cerrar' ? t.cerrar : m(necesidad.titulo);

  return <Hoja titulo={titulo} animar onCerrar={onCerrar}>
    {modo === 'ver' && <>
      <p className="m2-etiqueta" data-tono={activa ? 'medio' : necesidad.estado === 'acordada' ? 'ok' : 'neutro'}>{t.estado[necesidad.estado]}</p>
      {/* Lo que se pide primero; los datos, en una línea. Antes eran cuatro filas de rótulo y valor. */}
      <p className="m2-necesidad-texto">{m(necesidad.descripcion)}</p>
      <p className="m2-nota">{propia ? '' : t.publicadaPor(nombre(necesidad.duenoId))}{m(necesidad.tema)} · {textoDestino(necesidad.destino, lang)}{t.venceEl}<span className="m2-junto">{dia(necesidad.vence, lang)}</span></p>

      {acuerdo && <section className="m2-acuerdo" aria-label={t.acuerdo}>
        <h3>{t.acuerdoCon(nombre(acuerdo.elegidoId))}</h3>
        <dl className="m2-datos-lista">
          <div><dt>{t.que}</dt><dd>{acuerdo.que}</dd></div>
          <div><dt>{t.cuando}</dt><dd>{dia(acuerdo.cuando, lang)}</dd></div>
          <div><dt>{t.revision}</dt><dd>{acuerdo.revision}</dd></div>
          <div><dt>{t.estadoRotulo}</dt><dd>{acuerdo.estado === 'por confirmar' ? t.esperando(nombre(acuerdo.elegidoId)) : acuerdo.estado === 'confirmado' ? t.confirmado : t.rechazado}</dd></div>
        </dl>
        <p className="m2-nota">{t.noCrea}</p>
        {enEspera?.elegidoId === personaId && <div className="m2-acciones">
          <button type="button" className="mobile-action" onClick={() => despachar({ tipo: 'responderAcuerdo', id: necesidad.id, respuesta: 'confirmado' })}>{t.confirmar}</button>
          <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'responderAcuerdo', id: necesidad.id, respuesta: 'rechazado' })}>{t.rechazar}</button>
        </div>}
      </section>}

      {propia && notas.length > 0 && <section className="m2-seccion" aria-labelledby="m2-interesados">
        <h3 id="m2-interesados">{cuenta(notas.length, t.interesada, t.interesadas)}</h3>
        {/* Cada persona, una fila de la app: su nombre, su nota y, a la derecha, la acción de elegirla. */}
        <ul className="v-filas">{notas.map(n => <li key={n.personaId} className="v-fila m2-interesado">
          <p className="m2-interesado-texto"><strong>{nombre(n.personaId)}</strong><small>{lang === 'es' ? <>«{n.nota}»</> : <>“{m(n.nota)}”</>}</small></p>
          {activa && !enEspera && !estado.acuerdos.some(a => a.necesidadId === necesidad.id && a.elegidoId === n.personaId && a.estado === 'rechazado') &&
            <button type="button" className="m2-texto" aria-label={t.elegirA(nombre(n.personaId).split(' ')[0])} onClick={() => { setElegido(n.personaId); setModo('elegir'); }}>{t.elegir}<CaretRight aria-hidden="true" size={16} /></button>}
        </li>)}</ul>
      </section>}
      {!propia && mio && !mio.descartado && <p className="m2-nota">{t.mostraste(m(mio.nota), nombre(necesidad.duenoId).split(' ')[0])}</p>}
      {!propia && mio?.descartado && <p className="m2-nota">{t.descartaste}</p>}

      <div className="m2-acciones">
        {!propia && !mio && activa && !enEspera && <>
          <button type="button" className="mobile-action" onClick={() => setModo('interes')}>{t.meInteresa}</button>
          <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'descartar', id: necesidad.id })}>{t.descartar}</button>
        </>}
        {propia && necesidad.estado !== 'cerrada' && necesidad.estado !== 'vencida' &&
          <button type="button" className="m2-texto" onClick={() => setModo('cerrar')}>{t.cerrar}</button>}
      </div>
    </>}

    {modo === 'interes' && <Formulario accion={t.enviar} campos={[
      { id: 'nota', etiqueta: t.notaPara(nombre(necesidad.duenoId).split(' ')[0]), multilinea: true, obligatorio: true, maximo: 280, ayuda: t.soloQuien },
    ]} onGuardar={({ nota }) => { if (despachar({ tipo: 'mostrarInteres', id: necesidad.id, nota })) setModo('ver'); }} />}

    {modo === 'elegir' && <>
      <p>{t.escribeCon(nombre(elegido))}</p>
      <Formulario accion={t.enviarAcuerdo} campos={[
        { id: 'que', etiqueta: t.que, multilinea: true, obligatorio: true, maximo: 280 },
        { id: 'cuando', etiqueta: t.cuando, fecha: true, obligatorio: true },
        { id: 'revision', etiqueta: t.revision, obligatorio: true, maximo: 160 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'elegir', id: necesidad.id, elegidoId: elegido, que: datos.que, cuando: datos.cuando, revision: datos.revision })) setModo('ver'); }} />
    </>}

    {modo === 'cerrar' && <Formulario accion={t.cerrar} campos={[
      { id: 'motivo', etiqueta: t.motivo, opciones: MOTIVOS.map((valor, i) => ({ valor, texto: t.motivos[i] })), obligatorio: true },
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
  const lang = useLang();
  const t = COPY[lang];
  return <Hoja titulo={t.publicar} animar onCerrar={onCerrar}>
    <Formulario accion={t.publicar} campos={[
      { id: 'titulo', etiqueta: t.tituloCampo, obligatorio: true, maximo: 100 },
      { id: 'descripcion', etiqueta: t.descripcion, multilinea: true, obligatorio: true, maximo: 320 },
      { id: 'tema', etiqueta: t.equipoTema, obligatorio: true, maximo: 80 },
      { id: 'destino', etiqueta: t.visible, obligatorio: true, opciones: [
        { valor: 'grupo', texto: textoDestino(destinos.grupo, lang) }, { valor: 'area', texto: textoDestino(destinos.area, lang) }, { valor: 'todos', texto: t.todas }] },
      { id: 'vence', etiqueta: t.vence, fecha: true, obligatorio: true },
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
  const lang = useLang();
  const t = COPY[lang];
  const fila = (n: Necesidad) => {
    const interesados = notasVisibles(n, estado.intereses, n.duenoId).length;
    // En «Mis necesidades» no se repite el propio nombre; el estado se dice una vez, con su fecha.
    const propia = n.duenoId === personaId;
    const plazo = n.estado === 'vencida' ? t.vencio(dia(n.vence, lang)) : n.estado === 'acordada' || n.estado === 'cerrada' ? t.estado[n.estado] : t.venceFecha(dia(n.vence, lang));
    const quien = propia ? (interesados ? cuenta(interesados, t.interesada, t.interesadas) : n.estado === 'abierta' ? t.sinInteresados : '') : nombre(n.duenoId);
    return <li className="v-fila" key={n.id}><FilaEstado marca="neutra" texto={mensaje(n.titulo, lang)} nota={[quien, plazo].filter(Boolean).join(' · ')}
      alTocar={() => setAbierta(n.id)} /></li>;
  };
  const detalle = estado.necesidades.find(n => n.id === abierta);
  return <>
    <Titulo>{t.titulo}</Titulo>
    <button type="button" className="mobile-action" onClick={() => setAbierta('nueva')}><Plus size={20} aria-hidden="true" /> {t.publicar}</button>
    <section className="m2-seccion" aria-labelledby="m2-mis-necesidades">
      <h2 id="m2-mis-necesidades">{t.mias}</h2>
      {propias.length ? <ul className="v-filas">{propias.map(fila)}</ul> : <p className="v-vacio">{t.sinMias}</p>}
    </section>
    <section className="m2-seccion" aria-labelledby="m2-otras-necesidades">
      <h2 id="m2-otras-necesidades">{t.delArea}</h2>
      {otras.length ? <ul className="v-filas">{otras.map(fila)}</ul> : <p className="v-vacio">{t.sinOtras}</p>}
    </section>
    {abierta === 'nueva' && <Publicar onCerrar={() => setAbierta(null)} />}
    {detalle && <Detalle key={detalle.id} necesidad={detalle} onCerrar={() => setAbierta(null)} />}
  </>;
}
