'use client';

// Documentos del instructor: «Publicar documento» (archivo Word o PDF, título y destino; el error de
// validarArchivo va bajo el campo) y lo publicado con «Lectura confirmada: N de M» y quién falta.
// Subida de archivo: portada de src/app/app/ObservationAction.tsx:179-196 (input file, se limpia el valor y
// se prepara una URL local con URL.createObjectURL).
import { documentosVisibles } from '@/lib/lab/v2/permisos';
import { FilePlus } from '@phosphor-icons/react';
import { useId, useState } from 'react';
import { validarArchivo } from '@/lib/lab/v2/material';
import type { Destino } from '@/lib/lab/v2/tipos';
import Titulo from '../comun/Titulo';
import FilaEstado from '../FilaEstado';
import Hoja from '../Hoja';
import { LecturaDocumento } from '../VisorMaterial';
import { dia, persona as buscarPersona, textoDestino } from '../formato';
import { useMaqueta } from '../useMaqueta';

export function Publicar({ onCerrar }: { onCerrar: () => void }) {
  const { personaId, despachar } = useMaqueta();
  const id = useId();
  const persona = buscarPersona(personaId);
  const area = persona?.area ?? 'Transporte';
  const destinos: Record<string, Destino> = {
    'grupo-1': { tipo: 'grupo', grupo: 1, area }, 'grupo-2': { tipo: 'grupo', grupo: 2, area },
    'grupo-3': { tipo: 'grupo', grupo: 3, area }, 'grupo-4': { tipo: 'grupo', grupo: 4, area },
    area: { tipo: 'area', area }, todos: { tipo: 'todos' },
  };
  const [archivo, setArchivo] = useState<{ nombre: string; tipo: string; bytes: number; url: string } | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  return <Hoja titulo="Publicar documento" animar onCerrar={onCerrar}>
    <form className="m2-formulario" noValidate onSubmit={evento => {
      evento.preventDefault();
      const datos = new FormData(evento.currentTarget);
      const titulo = String(datos.get('titulo') ?? '').trim();
      const destino = String(datos.get('destino') ?? '');
      const fallos: Record<string, string> = {};
      if (!archivo) fallos.archivo = 'Elige un PDF o un Word.';
      if (!titulo) fallos.titulo = 'Completa este campo.';
      if (!destinos[destino]) fallos.destino = 'Elige para quién es.';
      setErrores(fallos);
      if (Object.keys(fallos).length) { document.getElementById(id + Object.keys(fallos)[0])?.focus(); return; }
      if (despachar({ tipo: 'publicarMaterial', titulo, destino: destinos[destino], archivo: archivo! })) onCerrar();
    }}>
      <div className="m2-campo">
        <label htmlFor={id + 'archivo'}>Archivo</label>
        <input id={id + 'archivo'} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          aria-invalid={errores.archivo ? true : undefined} aria-describedby={id + 'ayuda' + (errores.archivo ? ' ' + id + 'archivo-error' : '')}
          onChange={evento => {
            const elegido = evento.currentTarget.files?.[0];
            if (!elegido) return;
            const validado = validarArchivo(elegido.name, elegido.type, elegido.size);
            if (!validado.ok) { setArchivo(null); setErrores(e => ({ ...e, archivo: validado.error })); return; }
            setErrores(e => Object.fromEntries(Object.entries(e).filter(([clave]) => clave !== 'archivo')));
            setArchivo({ nombre: elegido.name, tipo: elegido.type, bytes: elegido.size, url: URL.createObjectURL(elegido) });
          }} />
        <p id={id + 'ayuda'} className="m2-nota">PDF o Word (.docx) de hasta 10 MB.</p>
        {errores.archivo && <p id={id + 'archivo-error'} className="m2-error" role="alert">{errores.archivo}</p>}
      </div>
      <div className="m2-campo">
        <label htmlFor={id + 'titulo'}>Título</label>
        <input id={id + 'titulo'} name="titulo" maxLength={120} aria-invalid={errores.titulo ? true : undefined} aria-describedby={errores.titulo ? id + 'titulo-error' : undefined} />
        {errores.titulo && <p id={id + 'titulo-error'} className="m2-error" role="alert">{errores.titulo}</p>}
      </div>
      <div className="m2-campo">
        <label htmlFor={id + 'destino'}>Para quién</label>
        <select id={id + 'destino'} name="destino" defaultValue="area" aria-invalid={errores.destino ? true : undefined}>
          {Object.entries(destinos).map(([clave, d]) => <option key={clave} value={clave}>{textoDestino(d)}</option>)}
        </select>
        {errores.destino && <p className="m2-error" role="alert">{errores.destino}</p>}
      </div>
      <div className="m2-acciones">
        <button type="submit" className="mobile-action">Publicar</button>
        <button type="button" className="m2-secundario" data-cerrar-hoja>Cancelar</button>
      </div>
    </form>
  </Hoja>;
}

export default function Documentos() {
  const { estado, personaId, abrir, detalle } = useMaqueta();
  const visibles = documentosVisibles({ rol: 'instructor', personaId }, estado);
  return <>
    <Titulo>Documentos</Titulo>
    <button type="button" className="mobile-action" onClick={() => abrir('publicar')}><FilePlus size={20} aria-hidden="true" /> Publicar documento</button>
    <ul className="v-filas">{[...visibles].reverse().map(m => <li className="v-fila" key={m.id}>
      <FilaEstado marca="neutra" texto={m.titulo} nota={`${textoDestino(m.destino)} · ${dia(m.publicadoEn)}`} alTocar={() => abrir('documento:' + m.id)} />
      <div className="m2-lectura-fila"><LecturaDocumento material={m} /></div>
    </li>)}</ul>
    {detalle === 'publicar' && <Publicar onCerrar={() => abrir(null)} />}
  </>;
}
