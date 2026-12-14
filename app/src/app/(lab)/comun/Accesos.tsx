'use client';

// Las secciones que no tienen pestaña viven en la pantalla donde se usan, como filas de la app. Antes estaban
// apiladas en una hoja «Todas las secciones». Reparto aprobado:
// Anuncios en el Inicio de cada rol; «Tu instructor te escucha» y Necesidades en Instrucción; Mensajes,
// Observaciones y Necesidades en Alumnos; Necesidades y Beneficios en Equipo; Beneficios en el Perfil del operador
// y del instructor. La Guía está en el menú del rol.
import type { Rol } from '@/lib/lab/three-step';
import { useLang, type Lang } from '@/lib/i18n';
import type { EstadoMaqueta } from '@/lib/lab/v2/tipos';
import { desviosVisibles } from '@/lib/lab/v2/permisos';
import FilaEstado from '../FilaEstado';
import { cuenta } from '../formato';
import { useMaqueta } from '../useMaqueta';

type Seccion = { id: string; titulo: string; dato: string };

const es = {
  necesidades: 'Necesidades', abierta: 'abierta', abiertas: 'abiertas', anuncios: 'Anuncios', publicado: 'publicado', publicados: 'publicados',
  sinAnuncios: 'Sin anuncios', beneficios: 'Beneficios', beneficiosDato: 'Las reglas y lo que cumples hoy', guia: 'Guía',
  guiaDato: 'Lo que vas necesitando, a medida que lo usas', escucha: 'Tu instructor te escucha', desvio: 'desvío abierto',
  desvios: 'desvíos abiertos', dudas: 'Dudas y desvíos', mensajes: 'Mensajes', porResponder: 'por responder',
  observaciones: 'Observaciones', registrada: 'registrada', registradas: 'registradas', beneficiosArea: 'Las reglas y los grupos del área',
  tambien: 'También en esta pantalla',
};
const en: typeof es = {
  necesidades: 'Needs', abierta: 'open', abiertas: 'open', anuncios: 'Announcements', publicado: 'published', publicados: 'published',
  sinAnuncios: 'No announcements', beneficios: 'Benefits', beneficiosDato: 'The rules and what you meet today', guia: 'Guide',
  guiaDato: 'What you need, as you use it', escucha: 'Your instructor listens', desvio: 'open deviation report',
  desvios: 'open deviation reports', dudas: 'Questions and deviation reports', mensajes: 'Messages', porResponder: 'to answer',
  observaciones: 'Observations', registrada: 'recorded', registradas: 'recorded', beneficiosArea: 'The rules and the groups of the area',
  tambien: 'Also on this screen',
};
const COPY: Record<Lang, typeof es> = { es, en };

function secciones(estado: EstadoMaqueta, rol: Rol, personaId: string, t: typeof es): Seccion[] {
  const abiertas = estado.necesidades.filter(n => n.estado === 'abierta' || n.estado === 'con interesados').length;
  const necesidades = { id: 'necesidades', titulo: t.necesidades, dato: cuenta(abiertas, t.abierta, t.abiertas) };
  const anuncios = { id: 'anuncios', titulo: t.anuncios, dato: estado.anuncios.length ? cuenta(estado.anuncios.length, t.publicado, t.publicados) : t.sinAnuncios };
  const beneficios = { id: 'beneficios', titulo: t.beneficios, dato: t.beneficiosDato };
  const guia = { id: 'guia', titulo: t.guia, dato: t.guiaDato };
  if (rol === 'operador') {
    const desvios = estado.desvios.filter(d => d.operadorId === personaId && d.estado !== 'cerrado').length;
    return [{ id: 'mensajes', titulo: t.escucha, dato: desvios ? cuenta(desvios, t.desvio, t.desvios) : t.dudas }, anuncios, necesidades, beneficios, guia];
  }
  if (rol === 'instructor') {
    const porResponder = estado.mensajes.filter(m => m.para === personaId && !m.respuesta).length;
    return [
      { id: 'mensajes', titulo: t.mensajes, dato: porResponder ? cuenta(porResponder, t.porResponder, t.porResponder) : cuenta(desviosVisibles({ rol: 'instructor', personaId }, estado).filter(d => d.estado !== 'cerrado').length, t.desvio, t.desvios) },
      anuncios,
      { id: 'observaciones', titulo: t.observaciones, dato: cuenta(estado.observaciones.filter(o => o.instructorId === personaId).length, t.registrada, t.registradas) },
      necesidades, beneficios, guia,
    ];
  }
  return [anuncios, necesidades, { ...beneficios, dato: t.beneficiosArea }, guia];
}

export default function Accesos({ ids, titulo }: { ids: string[]; titulo?: string }) {
  const { estado, rol, personaId, ir, abrir } = useMaqueta();
  const t = COPY[useLang()];
  if (!rol) return null;
  const todas = secciones(estado, rol, personaId, t);
  const filas = ids.map(id => todas.find(s => s.id === id)).filter((s): s is Seccion => !!s);
  if (!filas.length) return null;
  const lista = <ul className="v-filas" aria-label={titulo ? undefined : t.tambien}>{filas.map(({ id, titulo: texto, dato }) => <li className="v-fila" key={id}>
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
