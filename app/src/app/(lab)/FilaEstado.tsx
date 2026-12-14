'use client';

// Fila de lista con la forma de /app: .v-fila y .v-fila-enlace con su texto, una .v-pill de estado y el
// chevron (Uso directo de shell.css y organic-ui.css; marcado de FilaAporte en shell/actividad.tsx:136-147).
// El estado va escrito en la píldora, no solo en color.
import { CaretRight } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

export type Marca = 'pendiente' | 'alerta' | 'ok' | 'neutra';
// La marca da el tono de la píldora. La píldora aparece solo cuando quien llama pasa `estado`: una fila sin nada
// que la distinga de las demás no lleva píldora («Forma de las pantallas», regla 10).
const turnoDe: Record<Marca, string | undefined> = { pendiente: 'me-toca', alerta: 'alerta', ok: 'completo', neutra: undefined };

export default function FilaEstado({ marca, texto, nota, cifra, estado, alTocar, inicio }: {
  marca: Marca; texto: ReactNode; nota?: ReactNode; cifra?: number; estado?: string; alTocar?: () => void;
  /** Lo que va antes del texto: la imagen de un certificado en pequeño. */
  inicio?: ReactNode;
}) {
  const turno = turnoDe[marca];
  const etiqueta = estado;
  const cuerpo = <>
    {/* La cuenta va a la derecha, junto a la flecha; bajo el título, un resumen corto. */}
    {inicio}
    <span className="v-fila-texto"><strong>{texto}</strong>{nota && <small>{nota}</small>}</span>
    {cifra === undefined && etiqueta && <span className="v-fila-etiquetas"><span className="v-pill" data-turno={turno}>{etiqueta}</span></span>}
    {cifra !== undefined ? <span className="m2-fila-fin"><span className="v-cuenta">{cifra}</span>{alTocar && <CaretRight aria-hidden="true" size={18} />}</span>
      : alTocar ? <CaretRight className="v-chevron" aria-hidden="true" size={18} /> : <span aria-hidden="true" />}
  </>;
  return alTocar
    ? <button type="button" className="v-fila-enlace m2-fila-boton" data-con-inicio={inicio ? true : undefined} onClick={alTocar}>{cuerpo}</button>
    : <div className="v-fila-enlace" data-con-inicio={inicio ? true : undefined}>{cuerpo}</div>;
}
