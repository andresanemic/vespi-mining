'use client';

// La Guía: se abre desde cualquier pantalla, la acompaña la abeja y cada entrada
// lleva a la pantalla de la que habla. Las entradas aparecen a medida que la persona hace cosas; nadie gana nada por
// leerlas, y abrir una no cambia ningún dato. Desde aquí se vuelve a ver la bienvenida.
// Estructura de referencia: la enciclopedia de Football Manager (cada entrada lleva a su pantalla) y la guía de
// Stellar Oddity (se desbloquea haciendo). Acordeón con <details name>: una entrada abierta a la vez, sin código propio.
import { CaretRight } from '@phosphor-icons/react';
import { useLang, type Lang } from '@/lib/i18n';
import { entradasGuia } from '@/lib/lab/v2/guia';
import { mensaje } from '@/lib/lab/v2/mensajes';
import type { Rol } from '@/lib/lab/three-step';
import { ABEJAS } from '../arte';
import Hoja from '../Hoja';
import { useMaqueta } from '../useMaqueta';

const nombreSeccion = (rol: Rol, seccion: string) => ({
  inicio: 'Inicio', instruccion: 'Instrucción', autorizaciones: 'Autorizaciones', perfil: 'Perfil', alumnos: 'Alumnos',
  documentos: 'Documentos', validar: 'Validar', equipo: 'Equipo', mensajes: rol === 'operador' ? 'Tu instructor te escucha' : 'Mensajes',
}[seccion] ?? seccion);
const nombreSeccionEn = (rol: Rol, seccion: string) => ({
  inicio: 'Home', instruccion: 'Training', autorizaciones: 'Authorizations', perfil: 'Profile', alumnos: 'Trainees',
  documentos: 'Documents', validar: 'Validate', equipo: 'Team', mensajes: rol === 'operador' ? 'Your instructor listens' : 'Messages',
}[seccion] ?? seccion);

const es = {
  guia: 'Guía', intro: 'Lo que vas necesitando, a medida que lo usas.', ir: (seccion: string) => <>Ir a {seccion}</>,
  otraVez: 'Ver la bienvenida otra vez', seccion: nombreSeccion,
};
const en: typeof es = {
  guia: 'Guide', intro: 'What you need, as you use it.', ir: (seccion: string) => <>Go to {seccion}</>,
  otraVez: 'See the welcome again', seccion: nombreSeccionEn,
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Guia({ onCerrar }: { onCerrar: () => void }) {
  const { estado, rol, personaId, ir, aMano, despachar } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  if (!rol) return null;
  const entradas = entradasGuia(personaId, estado).filter(e => e.disponible);
  return <Hoja titulo={t.guia} animar={aMano} onCerrar={onCerrar} className="m2-guia">
    <header className="m2-guia-cabecera">
      {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
      <img className="m2-abeja-guia" src={ABEJAS.guia} alt="" width={96} height={96} decoding="async" />
      <p>{t.intro}</p>
    </header>
    <div className="m2-guia-entradas">
      {entradas.map(entrada => <details key={entrada.id} name="m2-guia" className="m2-guia-entrada">
        {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
        <summary><img className="m2-guia-abeja" src={ABEJAS.guia} alt="" width={28} height={28} decoding="async" />{mensaje(entrada.titulo, lang)}</summary>
        <div className="m2-guia-cuerpo">
          <p>{mensaje(entrada.texto, lang)}</p>
          <button type="button" className="m2-texto" onClick={() => ir(entrada.destino.seccion)}>
            {t.ir(t.seccion(rol, entrada.destino.seccion))}<CaretRight size={16} aria-hidden="true" />
          </button>
        </div>
      </details>)}
    </div>
    <button type="button" className="m2-texto" onClick={() => { if (despachar({ tipo: 'verBienvenida' })) ir('inicio'); }}>{t.otraVez}</button>
  </Hoja>;
}
