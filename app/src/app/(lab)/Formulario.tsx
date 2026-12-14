'use client';

// Formulario con error por campo y resumen enlazado cuando hay más de uno.
// Portado de V1/Formulario.tsx:1-100 (validación al salir del campo y al enviar, foco al único
// campo con error o al resumen). Cambios: clases m2-, fecha con <input type="date">, sin envío diferido.
import { useEffect, useId, useRef, useState } from 'react';
import { useLang, type Lang } from '@/lib/i18n';

export type Campo = {
  id: string; etiqueta: string; valor?: string; opciones?: readonly { valor: string; texto: string }[] | readonly string[];
  multilinea?: boolean; obligatorio?: boolean; fecha?: boolean; numero?: { min: number; max: number; paso: number };
  maximo?: number; ayuda?: string; validar?: (valor: string) => string | undefined;
};

const es = {
  completa: 'Completa este campo.', porCorregir: 'Campos por corregir', revisa: 'Revisa estos campos', opcional: ' (opcional)',
  elige: 'Elige una opción', cancelar: 'Cancelar',
};
const en: typeof es = {
  completa: 'Fill in this field.', porCorregir: 'Fields to fix', revisa: 'Check these fields', opcional: ' (optional)',
  elige: 'Choose an option', cancelar: 'Cancel',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Formulario({ campos, accion, onGuardar, cancelar = true }: {
  campos: Campo[]; accion: string; onGuardar: (datos: Record<string, string>) => boolean | void; cancelar?: boolean;
}) {
  const prefijo = useId();
  const t = COPY[useLang()];
  const [errores, setErrores] = useState<Record<string, string | undefined>>({});
  const [intentos, setIntentos] = useState(0);
  const resumen = useRef<HTMLDivElement>(null);
  const invalidos = campos.filter(campo => errores[campo.id]);
  useEffect(() => { if (intentos) resumen.current?.focus(); }, [intentos]);
  const validar = (campo: Campo, valor: string) => campo.validar?.(valor) ??
    (campo.obligatorio && !valor.trim() ? t.completa : undefined);

  return <form className="m2-formulario" noValidate onSubmit={evento => {
    evento.preventDefault();
    const datos = Object.fromEntries([...new FormData(evento.currentTarget)].map(([id, valor]) => [id, String(valor).trim()]));
    const fallos = Object.fromEntries(campos.map(campo => [campo.id, validar(campo, datos[campo.id] ?? '')]));
    setErrores(fallos);
    const porCorregir = campos.filter(campo => fallos[campo.id]);
    if (porCorregir.length) {
      if (porCorregir.length === 1) document.getElementById(prefijo + porCorregir[0].id)?.focus();
      else setIntentos(n => n + 1);
      return;
    }
    onGuardar(datos);
  }}>
    {intentos > 0 && invalidos.length > 1 && <div className="m2-resumen-errores" ref={resumen} role="group" aria-label={t.porCorregir} tabIndex={-1}>
      <strong>{t.revisa}</strong>
      <ul>{invalidos.map(campo => <li key={campo.id}><a className="m2-texto" href={'#' + prefijo + campo.id} onClick={evento => {
        evento.preventDefault(); document.getElementById(prefijo + campo.id)?.focus();
      }}>{campo.etiqueta}</a></li>)}</ul>
    </div>}
    {campos.map(campo => {
      const id = prefijo + campo.id;
      const error = errores[campo.id];
      const descritoPor = [campo.ayuda && id + '-ayuda', error && id + '-error'].filter(Boolean).join(' ') || undefined;
      const props = {
        id, name: campo.id, defaultValue: campo.valor ?? '', 'aria-invalid': error ? true : undefined, 'aria-describedby': descritoPor,
        'aria-required': campo.obligatorio || undefined,
        onBlur: (evento: React.FocusEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
          const valor = evento.currentTarget.value;
          if (errores[campo.id] !== undefined || valor) setErrores(actual => ({ ...actual, [campo.id]: validar(campo, valor) }));
        },
      };
      return <div className="m2-campo" key={campo.id}>
        <label htmlFor={id}>{campo.etiqueta}{!campo.obligatorio && <span className="m2-nota">{t.opcional}</span>}</label>
        {campo.opciones ? <select {...props}><option value="">{t.elige}</option>
          {campo.opciones.map(o => typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.valor} value={o.valor}>{o.texto}</option>)}</select>
          : campo.multilinea ? <textarea {...props} rows={3} maxLength={campo.maximo} />
            : campo.fecha ? <input {...props} type="date" />
              : campo.numero ? <input {...props} type="number" inputMode="decimal" min={campo.numero.min} max={campo.numero.max} step={campo.numero.paso} />
                : <input {...props} maxLength={campo.maximo} />}
        {campo.ayuda && <p id={id + '-ayuda'} className="m2-nota">{campo.ayuda}</p>}
        {error && <p id={id + '-error'} className="m2-error" role="alert">{error}</p>}
      </div>;
    })}
    <div className="m2-acciones">
      <button type="submit" className="mobile-action">{accion}</button>
      {cancelar && <button type="button" className="mobile-text-action" data-cerrar-hoja>{t.cancelar}</button>}
    </div>
  </form>;
}
