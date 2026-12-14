'use client';

// Beneficios: las reglas y, para la persona, si es elegible, qué cumple y
// qué le falta. Es por umbral: no hay ranking ni comparación entre personas, y la app no entrega ni decide nada.
import { elegibilidad, elegibilidadGrupo } from '@/lib/lab/v2/beneficios';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { alumnosDe } from '@/lib/lab/v2/tramite';
import type { Persona } from '@/lib/lab/three-step';
import Ayuda from './Ayuda';
import Hoja from '../Hoja';
import { persona as buscarPersona } from '../formato';
import { useMaqueta } from '../useMaqueta';

const REGLAS = [
  'El registro te hace elegible. La empresa revisa la calidad antes de entregar un beneficio.',
  'Cuenta lo que firmó otra persona.',
  'Es por umbral: quien lo cumple, lo recibe.',
  'Hay beneficio de grupo cuando todo el grupo cumple.',
];

/** El texto con su signo de ayuda pegado a la última palabra: el signo nunca baja solo a otra línea. */
function ConAyuda({ texto }: { texto: string }) {
  const corte = texto.lastIndexOf(' ');
  return <>{texto.slice(0, corte + 1)}<span className="m2-junto m2-con-signo">{texto.slice(corte + 1)}<Ayuda clave="indice" /></span></>;
}

export default function Beneficios({ onCerrar }: { onCerrar: () => void }) {
  const { estado, rol, personaId, aMano } = useMaqueta();
  const persona = buscarPersona(personaId);
  if (!rol || !persona) return null;
  const propia = elegibilidad(personaId, estado, FECHA_MAQUETA);
  const sinDatos = rol === 'operador' && !estado.recibos.some(r => r.alumnoId === personaId);
  // Los grupos que le tocan: el propio, los de sus alumnos o los de su área.
  const grupos: Persona['grupo'][] = rol === 'operador' ? [persona.grupo]
    : rol === 'instructor' ? [...new Set(alumnosDe(personaId, estado).map(a => a.grupo))].sort()
    : [1, 2, 3, 4];
  return <Hoja titulo="Beneficios" animar={aMano} onCerrar={onCerrar} className="m2-beneficios">
    <p className="m2-bajada">Reconocen lo que queda registrado y revisado.</p>
    <p className="m2-beneficio-aviso">Lo que firmas será revisado.</p>
    {propia && (sinDatos ? <p className="v-vacio">Todavía no hay registros para evaluar.</p> : <section className="m2-beneficio-propio" aria-label="Tu estado">
      <p className="m2-beneficio-estado" data-elegible={propia.elegible || undefined}>{propia.elegible ? 'Elegible · en revisión de calidad' : 'Aún no elegible'}</p>
      {propia.falta.length > 0 && <>
        <h3 id="m2-te-falta">Te falta</h3>
        <ul className="m2-beneficio-lista" data-tipo="falta" aria-labelledby="m2-te-falta">{propia.falta.map(f => <li key={f}>{/índice de cumplimiento/i.test(f) ? <ConAyuda texto={f} /> : f}</li>)}</ul>
      </>}
      {propia.cumple.length > 0 && <>
        <h3 id="m2-cumples">Cumples</h3>
        <ul className="m2-beneficio-lista" data-tipo="cumple" aria-labelledby="m2-cumples">{propia.cumple.map(c => <li key={c}>{/índice de cumplimiento/i.test(c) ? <ConAyuda texto={c} /> : c}</li>)}</ul>
      </>}
    </section>)}
    <section aria-labelledby="m2-beneficio-grupo">
      <h3 id="m2-beneficio-grupo">{grupos.length === 1 ? 'Tu grupo' : 'Grupos'}</h3>
      <ul className="m2-beneficio-grupos">{grupos.map(g => {
        const e = elegibilidadGrupo(persona.area, g, estado, FECHA_MAQUETA);
        return e && <li key={g}>Grupo {g}: {e.alDia} de {e.total} personas elegibles.</li>;
      })}</ul>
    </section>
    <section aria-labelledby="m2-beneficio-reglas">
      <h3 id="m2-beneficio-reglas">Cómo funciona</h3>
      <ul className="m2-beneficio-reglas">{REGLAS.map(r => <li key={r}>{r}</li>)}</ul>
      <p className="m2-nota">Qué se entrega y cuándo lo decide la empresa.</p>
    </section>
  </Hoja>;
}
