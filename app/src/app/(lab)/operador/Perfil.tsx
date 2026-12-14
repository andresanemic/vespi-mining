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

export function EvaluarInstructor() {
  const { estado, personaId, despachar } = useMaqueta();
  const promedio = promedioInstructor(estado.evaluacionesInstructor, 'instructor');
  const propia = estado.evaluacionesInstructor.find(e => e.operadorId === personaId && e.instructorId === 'instructor');
  return <section className="m2-seccion" aria-labelledby="m2-evaluar-instructor">
    <h2 id="m2-evaluar-instructor">Evalúa a tu instructor</h2>
    <p className="m2-nota">{nombre('instructor')}{promedio !== null ? ` · promedio ${promedio.toFixed(1).replace('.', ',')}` : ''}. Tu nota la ven tu instructor y la jefatura.</p>
    <Formulario key={propia?.fecha ?? 'nueva'} cancelar={false} accion={propia ? 'Actualizar evaluación' : 'Enviar evaluación'} campos={[
      { id: 'calificacion', etiqueta: 'Calificación de 1,0 a 7,0', numero: { min: 1, max: 7, paso: .1 }, obligatorio: true, valor: propia ? String(propia.calificacion) : '',
        validar: valor => { const n = Number(valor.replace(',', '.')); return !valor ? 'Completa este campo.' : n >= 1 && n <= 7 && Number.isInteger(Math.round(n * 100) / 10) ? undefined : 'Escribe una nota entre 1,0 y 7,0, con un decimal.'; } },
      { id: 'anotacion', etiqueta: 'Anotación', multilinea: true, obligatorio: true, maximo: 280, valor: propia?.anotacion },
    ]} onGuardar={datos => despachar({ tipo: 'evaluarInstructor', calificacion: Math.round(Number(datos.calificacion.replace(',', '.')) * 10) / 10, anotacion: datos.anotacion })} />
  </section>;
}

/** Autorizaciones destacadas: las que el operador elige mostrar en su perfil (Connect D1). */
function Destacadas() {
  const { estado, personaId, despachar } = useMaqueta();
  const destacadas = estado.perfiles.find(p => p.personaId === personaId)?.destacadas ?? [];
  const pases = pasesActuales(estado).filter(p => p.personaId === personaId);
  return <section className="v-bloque" aria-labelledby="m2-destacadas">
    <h2 id="m2-destacadas">Autorizaciones destacadas</h2>
    <ul className="v-filas">{pases.map(p => {
      const recibo = estado.recibos.find(r => r.id === p.reciboId);
      if (!recibo) return null;
      return <li className="v-fila" key={p.reciboId}>
        <label className="v-fila-enlace m2-fila-casilla">
          <span className="v-fila-texto"><strong>{recibo.equipo} · {recibo.programa}</strong></span>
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
