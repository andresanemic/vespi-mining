'use client';

// La Guía: se abre desde cualquier pantalla, la acompaña la abeja y cada entrada
// lleva a la pantalla de la que habla. Las entradas aparecen a medida que la persona hace cosas; nadie gana nada por
// leerlas, y abrir una no cambia ningún dato. Desde aquí se vuelve a ver la bienvenida.
// Estructura de referencia: la enciclopedia de Football Manager (cada entrada lleva a su pantalla) y la guía de
// Stellar Oddity (se desbloquea haciendo). Acordeón con <details name>: una entrada abierta a la vez, sin código propio.
import { CaretRight } from '@phosphor-icons/react';
import { entradasGuia } from '@/lib/lab/v2/guia';
import type { Rol } from '@/lib/lab/three-step';
import { ABEJAS } from '../arte';
import Hoja from '../Hoja';
import { useMaqueta } from '../useMaqueta';

const nombreSeccion = (rol: Rol, seccion: string) => ({
  inicio: 'Inicio', instruccion: 'Instrucción', autorizaciones: 'Autorizaciones', perfil: 'Perfil', alumnos: 'Alumnos',
  documentos: 'Documentos', validar: 'Validar', equipo: 'Equipo', mensajes: rol === 'operador' ? 'Tu instructor te escucha' : 'Mensajes',
}[seccion] ?? seccion);

export default function Guia({ onCerrar }: { onCerrar: () => void }) {
  const { estado, rol, personaId, ir, aMano, despachar } = useMaqueta();
  if (!rol) return null;
  const entradas = entradasGuia(personaId, estado).filter(e => e.disponible);
  return <Hoja titulo="Guía" animar={aMano} onCerrar={onCerrar} className="m2-guia">
    <header className="m2-guia-cabecera">
      {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
      <img className="m2-abeja-guia" src={ABEJAS.guia} alt="" width={96} height={96} decoding="async" />
      <p>Lo que vas necesitando, a medida que lo usas.</p>
    </header>
    <div className="m2-guia-entradas">
      {entradas.map(entrada => <details key={entrada.id} name="m2-guia" className="m2-guia-entrada">
        {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
        <summary><img className="m2-guia-abeja" src={ABEJAS.guia} alt="" width={28} height={28} decoding="async" />{entrada.titulo}</summary>
        <div className="m2-guia-cuerpo">
          <p>{entrada.texto}</p>
          <button type="button" className="m2-texto" onClick={() => ir(entrada.destino.seccion)}>
            Ir a {nombreSeccion(rol, entrada.destino.seccion)}<CaretRight size={16} aria-hidden="true" />
          </button>
        </div>
      </details>)}
    </div>
    <button type="button" className="m2-texto" onClick={() => { if (despachar({ tipo: 'verBienvenida' })) ir('inicio'); }}>Ver la bienvenida otra vez</button>
  </Hoja>;
}
