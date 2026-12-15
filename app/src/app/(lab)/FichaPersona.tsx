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
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

const es = {
  rut: 'RUT', cargo: 'Cargo', cargoArea: (cargo: string, area: string) => `${cargo} · Área ${area}`, grupo: 'Grupo', grupoN: (n: number) => `Grupo ${n}`,
  destacadas: 'Autorizaciones destacadas', verificar: 'Verificar', ningunaPropia: 'Aún no destacas ninguna.', ninguna: 'Sin autorizaciones destacadas.',
  contacto: 'Contacto', domicilio: 'Domicilio', historia: 'Historia personal', cv: 'CV y estudios', documentos: 'Documentos personales', venceEl: ' · vence el ',
  quienSoy: 'Quién soy', datosDe: (nombre: string) => 'Datos de ' + nombre, todos: 'Tú ves todos tus datos.', listo: 'Listo', elegir: 'Elegir quién ve cada campo',
  grupos: [['area', 'Lo ve tu área', 'Visible para el área'], ['privado', 'Solo tú', 'Privado']] as [string, string, string][],
  verHistoria: 'Ver historia, CV y documentos', unPrivado: 'Un campo es privado.', privados: (n: number) => `${n} campos son privados.`,
};
const en: typeof es = {
  rut: 'RUT (Chilean ID number)', cargo: 'Role', cargoArea: (cargo: string, area: string) => `${cargo} · ${area} area`, grupo: 'Group', grupoN: (n: number) => `Group ${n}`,
  destacadas: 'Featured authorizations', verificar: 'Verify', ningunaPropia: 'You have not featured any yet.', ninguna: 'No featured authorizations.',
  contacto: 'Contact', domicilio: 'Address', historia: 'Personal history', cv: 'CV and studies', documentos: 'Personal documents', venceEl: ' · expires on ',
  quienSoy: 'Who I am', datosDe: (nombre: string) => nombre + '’s details', todos: 'You see all your details.', listo: 'Done', elegir: 'Choose who sees each field',
  grupos: [['area', 'Your area sees it', 'Visible to the area'], ['privado', 'Only you', 'Private']],
  verHistoria: 'See history, CV and documents', unPrivado: 'One field is private.', privados: (n: number) => `${n} fields are private.`,
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function FichaPersona({ personaId }: { personaId: string }) {
  const { estado, personaId: actorId } = useMaqueta();
  const [eligiendo, setEligiendo] = useState(false);
  const lang = useLang();
  const t = COPY[lang];
  const m = (texto: string) => mensaje(texto, lang);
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
    campo('rut', t.rut, <span className="m2-sin-corte">{persona.rut}</span>),
    campo('cargo', t.cargo, t.cargoArea(etiqueta('cargo', persona.cargo, lang), etiqueta('area', persona.area, lang))),
    campo('grupo', t.grupo, t.grupoN(persona.grupo)),
    persona.rol !== 'operador' ? null : campo('autorizaciones', t.destacadas, destacadas.length ? <ul className="m2-lista-simple">{destacadas.map(r => {
      const vence = vencimientoDe(estado, r.id);
      return <li key={r.id}>{etiqueta('equipo', r.equipo, lang)} · {r.programa}{vence ? ' · ' + textoVigencia(vence, lang).texto.toLowerCase() : ''} · <a href={'?verificar=' + r.id}>{t.verificar}</a></li>;
    })}</ul> : propia ? t.ningunaPropia : t.ninguna),
    campo('contacto', t.contacto, <span className="m2-sin-corte">{`${persona.nombre.split(' ')[0].toLowerCase()}@faena-ejemplo.cl`}</span>),
    // A Chilean address is a proper name: it stays as written, marked as Spanish for screen readers.
    campo('domicilio', t.domicilio, lang === 'es' ? ficha.domicilio : <span lang="es">{ficha.domicilio}</span>),
  ];
  const historia = [
    campo('historia', t.historia, m(ficha.historia)),
    campo('cv', t.cv, <ul className="m2-lista-simple">
      {ficha.cv.map(c => <li key={c.periodo}>{m(c.periodo)}: {m(c.cargo)}</li>)}
      {ficha.estudios.map(e => <li key={e}>{m(e)}</li>)}
    </ul>),
    campo('documentos', t.documentos, <ul className="m2-lista-simple">{ficha.documentos.map(d => <li key={d.titulo}>
      {m(d.titulo)}{d.vence ? t.venceEl + dia(d.vence, lang) : ''}</li>)}</ul>),
  ];
  const ocultos = !propia && [...campos, ...historia].filter(c => c === null).length;
  return <section className="m2-seccion" aria-labelledby="m2-quien-soy">
    <h2 id="m2-quien-soy">{propia ? t.quienSoy : t.datosDe(persona.nombre.split(' ')[0])}</h2>
    {propia && <div className="m2-seccion-cabecera">
      <p className="m2-nota">{t.todos}</p>
      <button type="button" className="m2-texto" aria-expanded={eligiendo} onClick={() => setEligiendo(e => !e)}>{eligiendo ? t.listo : t.elegir}</button>
    </div>}
    {propia ? <div className="m2-ficha-grupos">
      {([[...t.grupos[0], UsersThree], [...t.grupos[1], LockSimple]] as const).map(([grupo, titulo, rotulo, Icono]) => {
        const suyos = campos.filter(c => c && grupoDe[c.key as CampoPerfil] === grupo);
        return suyos.length ? <section key={grupo} className="m2-ficha-grupo" data-grupo={grupo} aria-label={titulo}>
          <p className="m2-ficha-grupo-titulo"><Icono size={20} aria-hidden="true" /><strong>{titulo}</strong><span>{rotulo}</span></p>
          <dl className="m2-ficha">{suyos}</dl>
        </section> : null;
      })}
    </div> : <div className="m2-ficha-grupo"><dl className="m2-ficha">{campos}</dl></div>}
    <details className="m2-plegable" open={propia ? undefined : true}>
      <summary>{t.verHistoria}</summary>
      <dl className="m2-ficha">{historia}</dl>
    </details>
    {ocultos ? <p className="m2-nota">{ocultos === 1 ? t.unPrivado : t.privados(ocultos)}</p> : null}
  </section>;
}
