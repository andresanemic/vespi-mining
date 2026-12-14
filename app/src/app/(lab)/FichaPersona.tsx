'use client';

// «Quién soy»: cada campo pasa por puedeVer (Connect D1). La dueña ve todo y elige quién ve cada campo;
// el resto del área ve solo lo marcado «Visible para el área». Bloques plegables: portado de
// V1/PersonaFicha.tsx (ficha con secciones <details>).
import { puedeVer } from '@/lib/lab/v2/perfil';
import type { CampoPerfil } from '@/lib/lab/v2/tipos';
import { useState, type ReactNode } from 'react';
import { LockSimple, UsersThree } from '@phosphor-icons/react';
import PerfilVisibilidad from './PerfilVisibilidad';
import { dia, persona as buscarPersona, textoVigencia, vencimientoDe } from './formato';
import { useMaqueta } from './useMaqueta';

export default function FichaPersona({ personaId }: { personaId: string }) {
  const { estado, personaId: actorId } = useMaqueta();
  const [eligiendo, setEligiendo] = useState(false);
  const persona = buscarPersona(personaId);
  const perfil = estado.perfiles.find(p => p.personaId === personaId);
  const ficha = estado.fichas.find(f => f.personaId === personaId);
  if (!persona || !perfil || !ficha) return null;
  const propia = actorId === personaId;
  const ve = (campo: CampoPerfil) => puedeVer(perfil, persona, actorId, campo);
  const destacadas = estado.recibos.filter(r => perfil.destacadas.includes(r.id));

  // Cada campo es una fila: el rótulo a la izquierda y el dato a la derecha, con más peso. Quién lo ve ya no se repite
  // en cada fila: lo dice el grupo en que está («Lo ve tu área» o «Solo tú»). Antes eran seis celdas iguales, con tres
  // líneas del mismo peso cada una.
  const grupoDe: Partial<Record<CampoPerfil, 'area' | 'privado'>> = {};
  const campo = (clave: CampoPerfil, titulo: string, valor: ReactNode) => {
    if (!ve(clave)) return null;
    grupoDe[clave] = perfil.visibilidad[clave] === 'area' ? 'area' : 'privado';
    return <div className="m2-campo-ficha" key={clave} data-campo={clave}>
      <dt>{titulo}</dt>
      <dd>{valor}</dd>
      {propia && eligiendo && <dd className="m2-campo-ficha-ve"><PerfilVisibilidad campo={clave} /></dd>}
    </div>;
  };

  const campos = [
    // El RUT y el correo no se parten en dos líneas.
    campo('rut', 'RUT', <span className="m2-sin-corte">{persona.rut}</span>),
    campo('cargo', 'Cargo', `${persona.cargo} · Área ${persona.area}`),
    campo('grupo', 'Grupo', `Grupo ${persona.grupo}`),
    persona.rol !== 'operador' ? null : campo('autorizaciones', 'Autorizaciones destacadas', destacadas.length ? <ul className="m2-lista-simple">{destacadas.map(r => {
      const vence = vencimientoDe(estado, r.id);
      return <li key={r.id}>{r.equipo} · {r.programa}{vence ? ' · ' + textoVigencia(vence).texto.toLowerCase() : ''} · <a href={'?verificar=' + r.id}>Verificar</a></li>;
    })}</ul> : propia ? 'Aún no destacas ninguna.' : 'Sin autorizaciones destacadas.'),
    campo('contacto', 'Contacto', <span className="m2-sin-corte">{`${persona.nombre.split(' ')[0].toLowerCase()}@faena-ejemplo.cl`}</span>),
    campo('domicilio', 'Domicilio', ficha.domicilio),
  ];
  const historia = [
    campo('historia', 'Historia personal', ficha.historia),
    campo('cv', 'CV y estudios', <ul className="m2-lista-simple">
      {ficha.cv.map(c => <li key={c.periodo}>{c.periodo}: {c.cargo}</li>)}
      {ficha.estudios.map(e => <li key={e}>{e}</li>)}
    </ul>),
    campo('documentos', 'Documentos personales', <ul className="m2-lista-simple">{ficha.documentos.map(d => <li key={d.titulo}>
      {d.titulo}{d.vence ? ' · vence el ' + dia(d.vence) : ''}</li>)}</ul>),
  ];
  const ocultos = !propia && [...campos, ...historia].filter(c => c === null).length;
  return <section className="m2-seccion" aria-labelledby="m2-quien-soy">
    <h2 id="m2-quien-soy">{propia ? 'Quién soy' : 'Datos de ' + persona.nombre.split(' ')[0]}</h2>
    {propia && <div className="m2-seccion-cabecera">
      <p className="m2-nota">Tú ves todos tus datos.</p>
      <button type="button" className="m2-texto" aria-expanded={eligiendo} onClick={() => setEligiendo(e => !e)}>{eligiendo ? 'Listo' : 'Elegir quién ve cada campo'}</button>
    </div>}
    {propia ? <div className="m2-ficha-grupos">
      {([['area', 'Lo ve tu área', 'Visible para el área', UsersThree], ['privado', 'Solo tú', 'Privado', LockSimple]] as const).map(([grupo, titulo, etiqueta, Icono]) => {
        const suyos = campos.filter(c => c && grupoDe[c.key as CampoPerfil] === grupo);
        return suyos.length ? <section key={grupo} className="m2-ficha-grupo" data-grupo={grupo} aria-label={titulo}>
          <p className="m2-ficha-grupo-titulo"><Icono size={20} aria-hidden="true" /><strong>{titulo}</strong><span>{etiqueta}</span></p>
          <dl className="m2-ficha">{suyos}</dl>
        </section> : null;
      })}
    </div> : <div className="m2-ficha-grupo"><dl className="m2-ficha">{campos}</dl></div>}
    <details className="m2-plegable" open={propia ? undefined : true}>
      <summary>Ver historia, CV y documentos</summary>
      <dl className="m2-ficha">{historia}</dl>
    </details>
    {ocultos ? <p className="m2-nota">{ocultos === 1 ? 'Un campo es privado.' : `${ocultos} campos son privados.`}</p> : null}
  </section>;
}
