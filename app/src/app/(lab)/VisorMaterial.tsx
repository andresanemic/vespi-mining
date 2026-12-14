'use client';

// Documento del grupo: «Confirmar lectura» va antes del visor y se habilita después de abrir el documento;
// sigue habilitado al volver de un PDF abierto fuera de la app. Quién abrió cada documento vive en el estado de la
// app, por persona: se guarda con el recorrido y se borra al reiniciarlo.
// PDF: en escritorio dentro de la app con «Abrir en otra pestaña»; en el teléfono, «Abrir PDF» (Safari en
// iPhone no muestra bien un PDF incrustado). Word de ejemplo: vista previa HTML con «Descargar Word».
// Pestañas PDF/Word con flechas, Inicio y Fin: portado de src/components/LoreDesktop.tsx:298 (tabKeys).
// Contador y barra de lectura: .
import { ArrowSquareOut, DownloadSimple, FilePdf, FileDoc } from '@phosphor-icons/react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { lectura } from '@/lib/lab/v2/material';
import { personasV2 } from '@/lib/lab/v2/datos';
import { veTrabajo } from '@/lib/lab/v2/permisos';
import type { Material } from '@/lib/lab/v2/tipos';
import { cuenta, dia, nombre, textoDestino } from './formato';
import { useMaqueta } from './useMaqueta';

const pesoLegible = (bytes: number) => bytes > 1_000_000 ? (bytes / 1_000_000).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(bytes / 1000)) + ' KB';

export function LecturaDocumento({ material }: { material: Material }) {
  const { estado, rol, personaId } = useMaqueta();
  const { faltan } = lectura(material, estado.lecturas, personasV2);
  // Con nombre, solo las personas cuyos datos de trabajo ve quien mira (sus alumnos, su área); las demás, como cifra.
  const conNombre = faltan.filter((id: string) => veTrabajo({ rol: rol ?? 'operador', personaId }, id, estado));
  const otras = faltan.length - conNombre.length;
  const confirmados = estado.lecturas[material.id]?.length ?? 0;
  const total = confirmados + faltan.length;
  return <div className="m2-lectura">
    <p className="m2-lectura-cifra">Lectura confirmada: <strong>{confirmados} de {total}</strong></p>
    <span className="m2-barra" aria-hidden="true"><span style={{ width: total ? `${(confirmados / total) * 100}%` : 0 }} /></span>
    {faltan.length > 0 && <details className="m2-faltan">
      <summary>{cuenta(faltan.length, 'persona falta', 'personas faltan')}</summary>
      <ul>{conNombre.map((id: string) => <li key={id}>{nombre(id)}</li>)}{otras > 0 && <li>{conNombre.length ? 'Y ' : ''}{cuenta(otras, 'persona', 'personas')} de otros grupos</li>}</ul>
    </details>}
  </div>;
}

export default function VisorMaterial({ material }: { material: Material }) {
  const { estado, rol, personaId, despachar } = useMaqueta();
  const abierto = estado.aperturas[material.id]?.includes(personaId) ?? false;
  const esOperadorActual = rol === 'operador';
  const marcarAbierto = (id: string) => { if (esOperadorActual && !abierto) despachar({ tipo: 'abrirDocumento', id }); };
  const leido = estado.lecturas[material.id]?.includes(personaId) ?? false;
  const formatos = (['pdf', 'docx'] as const).filter(f => material.formatos[f] || material.subido?.formato === f);
  const [formato, setFormato] = useState(formatos[0]);
  const id = useId();
  const esOperador = rol === 'operador';
  const subido = material.subido;
  const url = material.formatos[formato] ?? '';
  // En escritorio el PDF se muestra dentro de la app: verlo cuenta como abrirlo. En el teléfono hay que
  // tocar «Abrir PDF». El visor de Chrome no avisa con onLoad, así que antes de marcarlo se comprueba que el
  // archivo responde: un documento que no cargó no cuenta como abierto.
  useEffect(() => {
    if (!esOperador || abierto || formato !== 'pdf' || !url || !window.matchMedia('(min-width: 901px)').matches) return;
    let vigente = true;
    fetch(url, { method: 'HEAD' }).then(respuesta => {
      if (vigente && respuesta.ok) despachar({ tipo: 'abrirDocumento', id: material.id });
    }).catch(() => {});
    return () => { vigente = false; };
  }, [esOperador, abierto, formato, url, material.id, despachar]);

  function teclas(actual: typeof formato, evento: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return;
    evento.preventDefault();
    const en = formatos.indexOf(actual);
    const siguiente = formatos[evento.key === 'Home' ? 0 : evento.key === 'End' ? formatos.length - 1 : (en + (evento.key === 'ArrowRight' ? 1 : -1) + formatos.length) % formatos.length];
    setFormato(siguiente);
    document.getElementById(id + siguiente)?.focus({ preventScroll: true });
  }

  return <article className="m2-documento" aria-labelledby={id + 'titulo'}>
    <header className="m2-documento-cabecera">
      <h2 id={id + 'titulo'}>{material.titulo}</h2>
      <p className="m2-nota">{textoDestino(material.destino)} · publicado por {nombre(material.autorId)} el <span className="m2-junto">{dia(material.publicadoEn)}</span></p>
    </header>

    {esOperador && <div className="m2-confirmar">
      {leido ? <p className="m2-etiqueta" data-tono="ok">Lectura confirmada</p> : <>
        <button type="button" className="mobile-action" disabled={!abierto} aria-describedby={abierto ? undefined : id + 'ayuda'}
          onClick={() => despachar({ tipo: 'confirmarLectura', id: material.id })}>Confirmar lectura</button>
        {!abierto && <p id={id + 'ayuda'} className="m2-nota">Abre el documento para poder confirmar la lectura.</p>}
      </>}
    </div>}
    {!esOperador && <LecturaDocumento material={material} />}

    {formatos.length > 1 && <div role="tablist" aria-label="Formato" className="m2-pestanas">
      {formatos.map(f => <button key={f} id={id + f} type="button" role="tab" aria-selected={f === formato} tabIndex={f === formato ? 0 : -1}
        aria-controls={id + 'panel'} onClick={() => setFormato(f)} onKeyDown={evento => teclas(f, evento)}>
        {f === 'pdf' ? <FilePdf size={18} aria-hidden="true" /> : <FileDoc size={18} aria-hidden="true" />}{f === 'pdf' ? 'PDF' : 'Word'}
      </button>)}
    </div>}

    <div id={id + 'panel'} role={formatos.length > 1 ? 'tabpanel' : undefined} aria-labelledby={formatos.length > 1 ? id + formato : undefined} className="m2-visor">
      {subido && !url ? <div className="m2-archivo">
        <p><strong>{subido.nombre}</strong> · {pesoLegible(subido.bytes)}</p>
        <p className="m2-nota">Archivo subido durante este recorrido. Existe solo en esta pestaña.</p>
      </div> : formato === 'pdf' ? <>
        <iframe className="m2-visor-pdf" src={url} title={'PDF: ' + material.titulo} />
        <a className="mobile-text-action m2-abrir-pdf" href={url} target="_blank" rel="noopener" onClick={() => marcarAbierto(material.id)}>
          <ArrowSquareOut size={20} aria-hidden="true" /><span className="m2-solo-escritorio">Abrir en otra pestaña</span><span className="m2-solo-movil">Abrir PDF</span>
        </a>
      </> : <>
        {material.formatos.vistaPrevia && <iframe className="m2-visor-word" src={material.formatos.vistaPrevia} title={'Vista previa: ' + material.titulo}
          onLoad={() => { if (esOperador) marcarAbierto(material.id); }} />}
        <a className="mobile-text-action" href={url} download onClick={() => marcarAbierto(material.id)}>
          <DownloadSimple size={20} aria-hidden="true" />Descargar Word
        </a>
      </>}
      {subido && url && <a className="mobile-text-action" href={url} download={subido.nombre} onClick={() => marcarAbierto(material.id)}>
        <DownloadSimple size={20} aria-hidden="true" />Descargar · {pesoLegible(subido.bytes)}
      </a>}
    </div>
  </article>;
}
