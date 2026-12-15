'use client';

// Perfil del operador: índice de cumplimiento, reconocimientos, «Quién soy» con visibilidad por campo y
// «Evalúa a tu instructor» (1,0 a 7,0 con anotación).
import { pasesActuales, promedioInstructor } from '@/lib/lab/v2/indicadores';
import FichaPersona from '../FichaPersona';
import Formulario from '../Formulario';
import IndiceCumplimiento from '../IndiceCumplimiento';
import Reconocimientos from '../Reconocimientos';
import TarjetaPersona from '../comun/TarjetaPersona';
import { nombre } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

const es = {
  evalua: 'Evalúa a tu instructor', promedio: (n: string) => ` · promedio ${n}`, laVen: '. Tu nota la ven tu instructor y la jefatura.',
  actualizar: 'Actualizar evaluación', enviar: 'Enviar evaluación', calificacion: 'Calificación de 1,0 a 7,0', completa: 'Completa este campo.',
  notaMal: 'Escribe una nota entre 1,0 y 7,0, con un decimal.', anotacion: 'Anotación', destacadas: 'Autorizaciones destacadas',
  decimal: (n: string) => n.replace('.', ','),
};
const en: typeof es = {
  evalua: 'Rate your instructor', promedio: (n: string) => ` · average ${n}`, laVen: '. Your instructor and the supervisor see your rating.',
  actualizar: 'Update rating', enviar: 'Send rating', calificacion: 'Rating from 1.0 to 7.0', completa: 'Fill in this field.',
  notaMal: 'Write a rating between 1.0 and 7.0, with one decimal.', anotacion: 'Comment', destacadas: 'Featured authorizations',
  decimal: (n: string) => n,
};
const COPY: Record<Lang, typeof es> = { es, en };

export function EvaluarInstructor() {
  const { estado, personaId, despachar } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const promedio = promedioInstructor(estado.evaluacionesInstructor, 'instructor');
  const propia = estado.evaluacionesInstructor.find(e => e.operadorId === personaId && e.instructorId === 'instructor');
  return <section className="m2-seccion" aria-labelledby="m2-evaluar-instructor">
    <h2 id="m2-evaluar-instructor">{t.evalua}</h2>
    <p className="m2-nota">{nombre('instructor')}{promedio !== null ? t.promedio(t.decimal(promedio.toFixed(1))) : ''}{t.laVen}</p>
    <Formulario key={propia?.fecha ?? 'nueva'} cancelar={false} accion={propia ? t.actualizar : t.enviar} campos={[
      { id: 'calificacion', etiqueta: t.calificacion, numero: { min: 1, max: 7, paso: .1 }, obligatorio: true, valor: propia ? String(propia.calificacion) : '',
        validar: valor => { const n = Number(valor.replace(',', '.')); return !valor ? t.completa : n >= 1 && n <= 7 && Number.isInteger(Math.round(n * 100) / 10) ? undefined : t.notaMal; } },
      { id: 'anotacion', etiqueta: t.anotacion, multilinea: true, obligatorio: true, maximo: 280, valor: propia && mensaje(propia.anotacion, lang) },
    ]} onGuardar={datos => despachar({ tipo: 'evaluarInstructor', calificacion: Math.round(Number(datos.calificacion.replace(',', '.')) * 10) / 10, anotacion: datos.anotacion })} />
  </section>;
}

/** Autorizaciones destacadas: las que el operador elige mostrar en su perfil (Connect D1). */
function Destacadas() {
  const { estado, personaId, despachar } = useMaqueta();
  const destacadas = estado.perfiles.find(p => p.personaId === personaId)?.destacadas ?? [];
  const pases = pasesActuales(estado).filter(p => p.personaId === personaId);
  const lang = useLang();
  return <section className="v-bloque" aria-labelledby="m2-destacadas">
    <h2 id="m2-destacadas">{COPY[lang].destacadas}</h2>
    <ul className="v-filas">{pases.map(p => {
      const recibo = estado.recibos.find(r => r.id === p.reciboId);
      if (!recibo) return null;
      return <li className="v-fila" key={p.reciboId}>
        <label className="v-fila-enlace m2-fila-casilla">
          <span className="v-fila-texto"><strong>{etiqueta('equipo', recibo.equipo, lang)} · {recibo.programa}</strong></span>
          <input type="checkbox" checked={destacadas.includes(recibo.id)}
            onChange={evento => despachar({ tipo: 'destacar', reciboId: recibo.id, activa: evento.target.checked })} />
        </label>
      </li>;
    })}</ul>
  </section>;
}

export default function Perfil() {
  const { personaId } = useMaqueta();
  return <>
    <TarjetaPersona personaId={personaId} />
    <IndiceCumplimiento personaId={personaId} />
    <Accesos ids={['beneficios']} />
    <Reconocimientos personaId={personaId} />
    <Destacadas />
    <FichaPersona personaId={personaId} />
    <EvaluarInstructor />
  </>;
}
