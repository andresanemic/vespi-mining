'use client';

// Las secciones que no tienen pestaña viven en la pantalla donde se usan, como filas de la app. Antes estaban
// apiladas en una hoja «Todas las secciones». Reparto aprobado:
// Anuncios en el Inicio de cada rol; «Tu instructor te escucha» y Necesidades en Instrucción; Mensajes,
// Observaciones y Necesidades en Alumnos; Necesidades y Beneficios en Equipo; Beneficios en el Perfil del operador
// y del instructor. La Guía está en el menú del rol.
import type { Rol } from '@/lib/lab/three-step';
import type { EstadoMaqueta } from '@/lib/lab/v2/tipos';
import { desviosVisibles } from '@/lib/lab/v2/permisos';
import FilaEstado from '../FilaEstado';
import { cuenta } from '../formato';
import { useMaqueta } from '../useMaqueta';

type Seccion = { id: string; titulo: string; dato: string };

function secciones(estado: EstadoMaqueta, rol: Rol, personaId: string): Seccion[] {
  const abiertas = estado.necesidades.filter(n => n.estado === 'abierta' || n.estado === 'con interesados').length;
  const necesidades = { id: 'necesidades', titulo: 'Necesidades', dato: cuenta(abiertas, 'abierta', 'abiertas') };
  const anuncios = { id: 'anuncios', titulo: 'Anuncios', dato: estado.anuncios.length ? cuenta(estado.anuncios.length, 'publicado', 'publicados') : 'Sin anuncios' };
  const beneficios = { id: 'beneficios', titulo: 'Beneficios', dato: 'Las reglas y lo que cumples hoy' };
  const guia = { id: 'guia', titulo: 'Guía', dato: 'Lo que vas necesitando, a medida que lo usas' };
  if (rol === 'operador') {
    const desvios = estado.desvios.filter(d => d.operadorId === personaId && d.estado !== 'cerrado').length;
    return [{ id: 'mensajes', titulo: 'Tu instructor te escucha', dato: desvios ? cuenta(desvios, 'desvío abierto', 'desvíos abiertos') : 'Dudas y desvíos' }, anuncios, necesidades, beneficios, guia];
  }
  if (rol === 'instructor') {
    const porResponder = estado.mensajes.filter(m => m.para === personaId && !m.respuesta).length;
    return [
      { id: 'mensajes', titulo: 'Mensajes', dato: porResponder ? cuenta(porResponder, 'por responder', 'por responder') : cuenta(desviosVisibles({ rol: 'instructor', personaId }, estado).filter(d => d.estado !== 'cerrado').length, 'desvío abierto', 'desvíos abiertos') },
      anuncios,
      { id: 'observaciones', titulo: 'Observaciones', dato: cuenta(estado.observaciones.filter(o => o.instructorId === personaId).length, 'registrada', 'registradas') },
      necesidades, beneficios, guia,
    ];
  }
  return [anuncios, necesidades, { ...beneficios, dato: 'Las reglas y los grupos del área' }, guia];
}

export default function Accesos({ ids, titulo }: { ids: string[]; titulo?: string }) {
  const { estado, rol, personaId, ir, abrir } = useMaqueta();
  if (!rol) return null;
  const todas = secciones(estado, rol, personaId);
  const filas = ids.map(id => todas.find(s => s.id === id)).filter((s): s is Seccion => !!s);
  if (!filas.length) return null;
  const lista = <ul className="v-filas" aria-label={titulo ? undefined : 'También en esta pantalla'}>{filas.map(({ id, titulo: texto, dato }) => <li className="v-fila" key={id}>
    <FilaEstado marca="neutra" texto={texto} nota={dato} alTocar={() => id === 'beneficios' ? abrir(id) : ir(id)} />
  </li>)}</ul>;
  // Un nombre de clase propio: con el de los accesos redondos retirados heredaba su grilla de cuatro columnas y la fila
  // quedaba de 76 px, cortando «Anuncios».
  if (!titulo) return <div className="m2-reparto" data-accesos>{lista}</div>;
  return <section className="m2-seccion m2-reparto" data-accesos aria-labelledby={'m2-reparto-' + ids[0]}>
    <h2 id={'m2-reparto-' + ids[0]}>{titulo}</h2>
    {lista}
  </section>;
}
