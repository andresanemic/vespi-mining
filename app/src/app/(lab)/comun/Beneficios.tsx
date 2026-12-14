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
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

const REGLAS = [
  'El registro te hace elegible. La empresa revisa la calidad antes de entregar un beneficio.',
  'Cuenta lo que firmó otra persona.',
  'Es por umbral: quien lo cumple, lo recibe.',
  'Hay beneficio de grupo cuando todo el grupo cumple.',
];

const es = {
  reglas: REGLAS as string[], titulo: 'Beneficios', bajada: 'Reconocen lo que queda registrado y revisado.', revisado: 'Lo que firmas será revisado.',
  sinRegistros: 'Todavía no hay registros para evaluar.', tuEstado: 'Tu estado', elegible: 'Elegible · en revisión de calidad', noElegible: 'Aún no elegible',
  teFalta: 'Te falta', cumples: 'Cumples', tuGrupo: 'Tu grupo', grupos: 'Grupos',
  grupo: (g: number, alDia: number, total: number) => <>Grupo {g}: {alDia} de {total} personas elegibles.</>, como: 'Cómo funciona',
  decide: 'Qué se entrega y cuándo lo decide la empresa.', indice: /índice de cumplimiento/i,
};
const en: typeof es = {
  reglas: [
    'The record makes you eligible. The company reviews the quality before granting a benefit.',
    'What counts is what another person signed.',
    'It works by threshold: whoever meets it receives it.',
    'There is a group benefit when the whole group meets it.',
  ],
  titulo: 'Benefits', bajada: 'They recognize what is recorded and reviewed.', revisado: 'What you sign will be reviewed.',
  sinRegistros: 'There are no records to evaluate yet.', tuEstado: 'Your status', elegible: 'Eligible · in quality review', noElegible: 'Not eligible yet',
  teFalta: 'You still need', cumples: 'You meet', tuGrupo: 'Your group', grupos: 'Groups',
  grupo: (g: number, alDia: number, total: number) => <>Group {g}: {alDia} of {total} people eligible.</>, como: 'How it works',
  decide: 'The company decides what is granted and when.', indice: /compliance index/i,
};
const COPY: Record<Lang, typeof es> = { es, en };

/** El texto con su signo de ayuda pegado a la última palabra: el signo nunca baja solo a otra línea. */
function ConAyuda({ texto }: { texto: string }) {
  const corte = texto.lastIndexOf(' ');
  return <>{texto.slice(0, corte + 1)}<span className="m2-junto m2-con-signo">{texto.slice(corte + 1)}<Ayuda clave="indice" /></span></>;
}

export default function Beneficios({ onCerrar }: { onCerrar: () => void }) {
  const { estado, rol, personaId, aMano } = useMaqueta();
  const persona = buscarPersona(personaId);
  const lang = useLang();
  const t = COPY[lang];
  const m = (texto: string) => mensaje(texto, lang);
  if (!rol || !persona) return null;
  const propia = elegibilidad(personaId, estado, FECHA_MAQUETA);
  const sinDatos = rol === 'operador' && !estado.recibos.some(r => r.alumnoId === personaId);
  // Los grupos que le tocan: el propio, los de sus alumnos o los de su área.
  const grupos: Persona['grupo'][] = rol === 'operador' ? [persona.grupo]
    : rol === 'instructor' ? [...new Set(alumnosDe(personaId, estado).map(a => a.grupo))].sort()
    : [1, 2, 3, 4];
  return <Hoja titulo={t.titulo} animar={aMano} onCerrar={onCerrar} className="m2-beneficios">
    <p className="m2-bajada">{t.bajada}</p>
    <p className="m2-beneficio-aviso">{t.revisado}</p>
    {propia && (sinDatos ? <p className="v-vacio">{t.sinRegistros}</p> : <section className="m2-beneficio-propio" aria-label={t.tuEstado}>
      <p className="m2-beneficio-estado" data-elegible={propia.elegible || undefined}>{propia.elegible ? t.elegible : t.noElegible}</p>
      {propia.falta.length > 0 && <>
        <h3 id="m2-te-falta">{t.teFalta}</h3>
        <ul className="m2-beneficio-lista" data-tipo="falta" aria-labelledby="m2-te-falta">{propia.falta.map(f => <li key={f}>{t.indice.test(m(f)) ? <ConAyuda texto={m(f)} /> : m(f)}</li>)}</ul>
      </>}
      {propia.cumple.length > 0 && <>
        <h3 id="m2-cumples">{t.cumples}</h3>
        <ul className="m2-beneficio-lista" data-tipo="cumple" aria-labelledby="m2-cumples">{propia.cumple.map(c => <li key={c}>{t.indice.test(m(c)) ? <ConAyuda texto={m(c)} /> : m(c)}</li>)}</ul>
      </>}
    </section>)}
    <section aria-labelledby="m2-beneficio-grupo">
      <h3 id="m2-beneficio-grupo">{grupos.length === 1 ? t.tuGrupo : t.grupos}</h3>
      <ul className="m2-beneficio-grupos">{grupos.map(g => {
        const e = elegibilidadGrupo(persona.area, g, estado, FECHA_MAQUETA);
        return e && <li key={g}>{t.grupo(g, e.alDia, e.total)}</li>;
      })}</ul>
    </section>
    <section aria-labelledby="m2-beneficio-reglas">
      <h3 id="m2-beneficio-reglas">{t.como}</h3>
      <ul className="m2-beneficio-reglas">{t.reglas.map(r => <li key={r}>{r}</li>)}</ul>
      <p className="m2-nota">{t.decide}</p>
    </section>
  </Hoja>;
}
