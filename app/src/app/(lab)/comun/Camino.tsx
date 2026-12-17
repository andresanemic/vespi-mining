'use client';

// El camino: la escena de faena arriba, una sola tarjeta de papel encima y la ruta Inicia, Puedo, Más y
// Avanza como imagen de la app.
// Escena y tarjeta: adaptado de un prototipo propio (.scene-stage, .scene-shade)
// (.context-panel, opaca; la palabra que importa va en el color de acento, sin itálica); la escena es
// faena-v1.webp por --app-garden.
// Riel que se dibuja y nodos que aparecen: portado de src/app/app/shell/AppShell.tsx:150-170 (gsap.matchMedia,
// '--recibo-rail' de 0 a 1 en .28 s, nodos de escala .72 a 1 con stagger .045).
// Cambio declarado frente a la fuente: el riel tarda .6 s y no .28 s, porque aquí cruza toda la tarjeta (cuatro
// etapas) y allá une tres pasos de una fila; a .28 s el trazo no se alcanza a ver. Los nodos conservan sus valores.
// Estallido al llegar a una etapa: 
// 650-668 (pétalo, hoja y destello que salen en círculo, giran y caen), con los colores de /app.
// Halo del sello: keyframes v-seal-halo de shell/organic-ui.css:975-986. La abeja son stickers de la marca.
import { alumnosDe, enManosDe } from '@/lib/lab/v2/tramite';
import { alDia } from '@/lib/lab/v2/indicadores';
import { CaretRight, Check } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { gsap } from '@/lib/gsap';
import { abeja as abejaDe, conteoPorPrograma, ESTACIONES, estaciones, lugar, lugarPorTipo, porCelebrar, porEstacion, programasDe, proximoPaso, type Estacion } from '@/lib/lab/v2/camino';
import { FECHA_MAQUETA, programasV2 } from '@/lib/lab/v2/datos';
import { senalDelDia } from '@/lib/lab/v2/senales';
import type { Persona } from '@/lib/lab/three-step';
import { cuenta, dia, nombre, primerNombre } from '../formato';
import { muestraBienvenida, preguntaPrimeraVez } from '@/lib/lab/v2/guia';
import { ABEJAS, EMBLEMAS } from '../arte';
import { elegirVistaProgramas, useVistaProgramas, type VistaProgramas } from './vistaProgramas';
import Ayuda from './Ayuda';
import QueSigue, { useQueSigue } from './QueSigue';
import { irADestino } from './destinos';
import { useMaqueta } from '../useMaqueta';
import { paymentProofRequest } from './proofFlow';
import { PROOF_COPY } from '../operador/proofCopy';
import { useLang, type Lang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

// La abeja minera, cada sticker en su lugar: saluda al llegar, mira el plazo cuando algo vence, lee
// cuando hay un documento, espera el turno con la evaluación en curso, descansa con todo al día y muestra la medalla
// al alcanzar una etapa.
const STICKERS = {
  saludo: ABEJAS.saludo, plazo: ABEJAS.plazo, lectura: ABEJAS.lectura, lupa: ABEJAS.operadora,
  pausa: ABEJAS.alDia, celebracion: ABEJAS.etapa, instructora: ABEJAS.instructora, senal: ABEJAS.lupa,
} as const;
export type Abeja = keyof typeof STICKERS;

const rotulo: Record<Estacion['estado'], string> = {
  alcanzada: 'programa con certificado', actual: 'tu programa actual', siguiente: 'próximo programa', futura: 'programa futuro', 'sin-certificado': 'sin certificado propio',
};
const es = {
  rotulo, tusProgramas: 'Tus programas', verCertificadoDe: (programa: string) => 'Ver certificado de ' + programa, verCertificado: 'Ver certificado',
  sinCertificado: 'Sin certificado', enRuta: 'En ruta', porTipo: 'Por tipo', verProgramas: 'Ver los programas', tuGrupo: 'Tu grupo', persona: 'persona', personas: 'personas',
  porPrograma: ', por programa', grupoPorPrograma: 'Tu grupo por programa', sinProgramas: (n: number) => n === 1 ? '1 persona aún sin programas' : `${n} personas aún sin programas`,
  tuRuta: 'Tu ruta', personasPorPrograma: 'Personas por programa', personaSin: 'persona aún sin programas', personasSin: 'personas aún sin programas',
  enEspera: (programa: string, quien: string, desde: string) => `Tu evaluación de ${programa} está con ${quien} desde el ${desde}.`, alDia: /^Estás al día\. ?/,
  hola: 'Hola, ', llegaste: (nombre: string) => <>Llegaste a {nombre}</>, todoAlDia: 'Tienes todo al día.',
};
const en: typeof es = {
  rotulo: { alcanzada: 'program with a certificate', actual: 'your current program', siguiente: 'next program', futura: 'future program', 'sin-certificado': 'no certificate of your own' },
  tusProgramas: 'Your programs', verCertificadoDe: (programa: string) => 'See the ' + programa + ' certificate', verCertificado: 'See certificate',
  sinCertificado: 'No certificate', enRuta: 'As a route', porTipo: 'By type', verProgramas: 'View the programs', tuGrupo: 'Your group', persona: 'person', personas: 'people',
  porPrograma: ', by program', grupoPorPrograma: 'Your group by program', sinProgramas: (n: number) => n === 1 ? '1 person with no program yet' : `${n} people with no program yet`,
  tuRuta: 'Your route', personasPorPrograma: 'People by program', personaSin: 'person with no program yet', personasSin: 'people with no program yet',
  enEspera: (programa: string, quien: string, desde: string) => `Your ${programa} evaluation is with ${quien} since ${desde}.`, alDia: /^You are up to date\. ?/,
  hola: 'Hi, ', llegaste: (nombre: string) => <>You reached {nombre}</>, todoAlDia: 'You are all up to date.',
};
const COPY: Record<Lang, typeof es> = { es, en };

// Catorce piezas repartidas en círculo; el ángulo y la distancia salen del índice, sin azar.
const PIEZAS = Array.from({ length: 14 }, (_, i) => {
  const angulo = (i / 14) * Math.PI * 2 + (i % 3) * .2;
  const distancia = 58 + (i * 37) % 44;
  return {
    tipo: (['destello', 'petalo', 'hoja'] as const)[i % 3],
    estilo: { '--dx': `${Math.round(Math.cos(angulo) * distancia)}px`, '--dy': `${Math.round(Math.sin(angulo) * distancia * .8 - 24)}px`,
      '--giro': `${(i * 97) % 540 - 270}deg`, '--espera': `${i * 18}ms` } as CSSProperties,
  };
});

/** Escena de faena con una tarjeta de papel encima: el texto nunca va sobre la imagen sin fondo. */
export function Escena({ titulo, abeja, celebrar, children, corta, alDia = false, clase }: {
  titulo: string; abeja?: Abeja; celebrar?: boolean; children: ReactNode; corta?: boolean; alDia?: boolean; clase?: string;
}) {
  return <section className={'m2-camino' + (clase ? ' ' + clase : '')} data-celebrar={celebrar || undefined} data-corta={corta || undefined} data-sin-abeja={abeja ? undefined : true}
    data-al-dia={alDia ? 'true' : undefined} aria-labelledby={titulo}>
    <div className="m2-camino-escena" aria-hidden="true" />
    {abeja && <div className="m2-camino-abeja">
      {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, como shell/OrganicAtmosphere.tsx:27 */}
      <img className="m2-abeja" key={abeja} src={STICKERS[abeja]} alt="" width={132} height={132} decoding="async" />
      {celebrar && <span className="m2-estallido" aria-hidden="true">{PIEZAS.map((p, i) => <i key={i} data-tipo={p.tipo} style={p.estilo} />)}</span>}
    </div>}
    <div className="m2-camino-texto">{children}</div>
  </section>;
}

/** Los cuatro programas de una persona «por tipo»: piezas iguales, sin riel ni orden. Cada una dice para qué es el
 * programa (como lo define Francisco) y si la persona tiene certificado; con certificado, se abre. */
export function ProgramasPorTipo({ personaId }: { personaId: string }) {
  const { estado, abrir } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  return <ul role="list" aria-label={t.tusProgramas} className="m2-programas-tipo">
    {programasDe(personaId, estado).map(p => <li key={p.id} data-tiene={p.certificadoId ? true : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- emblema local de la marca, aprobado (arte/index.ts) */}
      <img src={EMBLEMAS[p.nombre]} alt="" width={56} height={56} decoding="async" />
      {/* Una línea que va sola en su pieza empieza con mayúscula. */}
      <span className="m2-programa-texto"><strong>{p.nombre}</strong><small>{mensaje(p.sentido, lang).charAt(0).toUpperCase() + mensaje(p.sentido, lang).slice(1)}</small></span>
      {p.certificadoId
        ? <button type="button" className="m2-texto" onClick={() => abrir('certificado:' + p.certificadoId)} aria-label={t.verCertificadoDe(p.nombre)}>{t.verCertificado}</button>
        : <span className="m2-programa-sin">{t.sinCertificado}</span>}
    </li>)}
  </ul>;
}

/** El grupo del instructor como lugar (acuerdo, punto 10): cuántos de sus alumnos hay en cada programa. Son cuatro
 * piezas iguales, sin línea ni nodos: un conteo por programa no es una ruta y no sugiere por dónde se empieza. */
/** Cómo ver los cuatro programas: en ruta (por defecto) o por tipo. Va en el Inicio del operador, junto a lo que cambia:
 * dentro del panel de apariencia había que adivinar qué hacía. */
function SelectorProgramas() {
  const vista = useVistaProgramas();
  const t = COPY[useLang()];
  const opciones: [VistaProgramas, string][] = [['ruta', t.enRuta], ['tipo', t.porTipo]];
  return <div className="m2-segmentado m2-selector-programas" role="radiogroup" aria-label={t.verProgramas}>
    {opciones.map(([valor, texto]) => <label key={valor} data-activo={vista === valor || undefined}>
      <input type="radio" name="m2-vista-programas" value={valor} checked={vista === valor} onChange={() => elegirVistaProgramas(valor)} />
      <span>{texto}</span>
    </label>)}
  </div>;
}

export function GrupoEnRuta() {
  const { estado, personaId } = useMaqueta();
  const alumnos = alumnosDe(personaId, estado) as Persona[];
  const vista = useVistaProgramas();
  const t = COPY[useLang()];
  if (!alumnos.length) return null;
  const { porPrograma, sinPrograma } = conteoPorPrograma(alumnos.map(a => a.id), estado, vista);
  return <div className="m2-grupo-ruta" data-ancla="protagonista">
    <p className="m2-camino-lugar"><strong>{t.tuGrupo}</strong><span>{cuenta(alumnos.length, t.persona, t.personas)}{t.porPrograma}</span></p>
    <ul role="list" aria-label={t.grupoPorPrograma} className="m2-conteo-programas">
    {ESTACIONES.map((id, i) => {
      const cuantos = porPrograma[i];
      return <li key={id} className="m2-estacion" data-estado={cuantos ? 'alcanzada' : 'futura'}>
        <div>
          <strong className="m2-estacion-cifra">{cuantos}</strong>
          <span className="m2-estacion-nombre">{programasV2[i]}</span>
        </div>
      </li>;
    })}
    </ul>
    {sinPrograma > 0 && <p className="m2-nota">{t.sinProgramas(sinPrograma)}</p>}
  </div>;
}

/** La ruta de una persona. Tocar una etapa con certificado lo abre; las demás dicen qué programa es (el sentido
 * que le dio Francisco) y qué falta. Una etapa sin certificado propio no lleva visto. */
export function Ruta({ personaId }: { personaId: string }) {
  const { estado, abrir } = useMaqueta();
  const lista = estaciones(personaId, estado);
  const actual = lista.findIndex(e => e.estado === 'actual');
  const avance = (Math.max(actual, 0) / (ESTACIONES.length - 1)).toFixed(4);
  const [aviso, setAviso] = useState('');
  const lang = useLang();
  const t = COPY[lang];
  const ruta = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const nodo = ruta.current;
    if (!nodo || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const movimiento = gsap.matchMedia();
    movimiento.add('(prefers-reduced-motion: no-preference)', () => {
      const linea = gsap.timeline({ defaults: { ease: 'power3.out' } });
      linea.fromTo(nodo, { '--ruta-avance': 0 }, { '--ruta-avance': Number(avance), duration: .6 }, .1)
        .fromTo(nodo.querySelectorAll('.m2-estacion-nodo'), { scale: .72 }, { scale: 1, duration: .19, stagger: .045, clearProps: 'transform' }, .16);
    });
    return () => movimiento.revert();
  }, [avance]);
  function tocar(e: Estacion) {
    if (e.certificadoId) { setAviso(''); abrir('certificado:' + e.certificadoId); }
    else setAviso(`${e.nombre} · ${mensaje(e.sentido, lang)}.${e.falta ? ' ' + mensaje(e.falta, lang) : ''}`);
  }
  return <>
    <ol ref={ruta} role="list" aria-label={t.tuRuta} className="m2-ruta" data-avance={avance} style={{ '--ruta-avance': avance } as CSSProperties}>
      {lista.map(e => <li key={e.id} className="m2-estacion" data-estado={e.estado}>
        <button type="button" onClick={() => tocar(e)}>
          <span className="m2-estacion-nodo" aria-hidden="true">{(e.estado === 'alcanzada' || e.estado === 'actual') && <Check size={14} weight="bold" />}</span>
          <span className="m2-estacion-nombre">{e.nombre}</span>
          <span className="sr-only">, {mensaje(e.sentido, lang)}, {t.rotulo[e.estado]}</span>
        </button>
      </li>)}
    </ol>
    <p role="status" className="m2-ruta-aviso">{aviso}</p>
  </>;
}

/** La misma ruta con el área encima: cuántas personas hay en cada etapa, sin nombres. */
export function RutaArea({ area, soloRiel = false }: { area: Persona['area']; soloRiel?: boolean }) {
  const { estado } = useMaqueta();
  const conteo = porEstacion(estado, area);
  const t = COPY[useLang()];
  const riel = <ul role="list" aria-label={t.personasPorPrograma} className="m2-conteo-programas">
    {ESTACIONES.map((id, i) => <li key={id} className="m2-estacion" data-estado={conteo[id] ? 'alcanzada' : 'futura'}>
      <div>
        <strong className="m2-estacion-cifra">{conteo[id]}</strong>
        <span className="m2-estacion-nombre">{programasV2[i]}</span>
      </div>
    </li>)}
  </ul>;
  if (soloRiel) return riel;
  return <section className="v-bloque" aria-labelledby="m2-etapas-area">
    <div className="m2-con-ayuda"><h2 id="m2-etapas-area">{t.personasPorPrograma}</h2><Ayuda clave="etapa" /></div>
    <ul role="list" aria-labelledby="m2-etapas-area" className="m2-conteo-programas">
      {ESTACIONES.map((id, i) => <li key={id} className="m2-estacion" data-estado={conteo[id] ? 'alcanzada' : 'futura'}>
        <div>
          <strong className="m2-estacion-cifra">{conteo[id]}</strong>
          <span className="m2-estacion-nombre">{programasV2[i]}</span>
        </div>
      </li>)}
    </ul>
    {conteo.sinEstacion > 0 && <p className="m2-nota">{cuenta(conteo.sinEstacion, t.personaSin, t.personasSin)}</p>}
  </section>;
}

/** Inicio del operador: saludo, su lugar en la ruta, el próximo paso en una frase y una sola acción. */
export default function CaminoOperador() {
  const { estado, personaId, lista, despachar, ir, abrir } = useMaqueta();
  const debe = lista && porCelebrar(personaId, estado);
  const [celebra, setCelebra] = useState(false);
  useEffect(() => {
    if (!debe) return;
    // La celebración se muestra en esta visita y se anota de inmediato: al recargar ya no vuelve.
    const reloj = window.setTimeout(() => { setCelebra(true); despachar({ tipo: 'celebrar' }); }, 0);
    return () => window.clearTimeout(reloj);
  }, [debe, despachar]);
  const lang = useLang();
  const t = COPY[lang];
  const m = (texto: string) => mensaje(texto, lang);
  const { texto, etapas } = lugar(personaId, estado);
  const porTipo = useVistaProgramas() === 'tipo';
  const paso = proximoPaso(personaId, estado);
  // After a step this visit signed, the next step says which role follows.
  const sigue = useQueSigue('operador');
  const request = lista ? paymentProofRequest() : undefined;
  const proofNext = request && !request.status && estado.pases.some(p => p.personaId === personaId && p.reciboId === request.certificationId);
  // Su señal no es otra tarjeta: es el porqué del próximo paso (sin perder su protagonista, la ruta).
  const senal = lista ? senalDelDia(personaId, estado, FECHA_MAQUETA) : null;
  const porQue = senal && paso.accion && (senal.destino.detalle === paso.accion.destino || (senal.tipo === 'falta-para-etapa' && paso.accion.destino === 'solicitar')) ? senal.porQue : null;
  const actual = estaciones(personaId, estado).find(e => e.estado === 'actual');
  // Mientras la abeja habla en la franja de bienvenida, no aparece otra vez en la tarjeta.
  const enFranja = lista && (preguntaPrimeraVez(personaId, estado) || muestraBienvenida(personaId, estado));
  const momento = abejaDe(personaId, estado, celebra);
  const destino = paso.accion?.destino ?? '';
  // «Todo al día»: nada que hacer ella ahora. Un trámite que espera a otra persona no lo quita: se dice quién lo tiene.
  const estaAlDia = lista && !celebra && !proofNext && alDia(personaId, 'operador', estado, FECHA_MAQUETA);
  const enEspera = estaAlDia ? estado.recibos.filter(r => r.alumnoId === personaId).map(r => ({ r, manos: enManosDe(r, estado) })).find(x => x.manos && x.manos.rol !== 'operador') : undefined;
  const abeja: Abeja = estaAlDia ? 'pausa' : momento !== 'saludo' ? momento : destino.startsWith('renovar') ? 'plazo' : destino.startsWith('documento') ? 'lectura' : 'saludo';
  const fraseAlDia = enEspera ? t.enEspera(enEspera.r.programa, nombre(enEspera.manos!.personaId), dia(enEspera.manos!.desde, lang)) : m(paso.frase).replace(t.alDia, '');
  return <Escena titulo="m2-portada-titulo" abeja={enFranja && !celebra ? undefined : abeja} celebrar={celebra} alDia={estaAlDia}>
    <h1 id="m2-portada-titulo" data-titulo-seccion data-ancla="titulo" tabIndex={-1}>{t.hola}<span className="m2-acento">{primerNombre(personaId)}</span></h1>
    <div className="m2-camino-cabecera">
      {porTipo ? <p className="m2-camino-lugar"><strong>{m(lugarPorTipo(personaId, estado).texto)}</strong></p>
        : <p className="m2-camino-lugar"><strong>{m(texto)}</strong>{/* El signo viaja con la última palabra y nunca queda solo en una línea, como en Beneficios. */}<span className="m2-junto m2-con-signo">{m(etapas)}<Ayuda clave="etapa" /></span></p>}
      <SelectorProgramas />
    </div>
    <div data-ancla="protagonista">{porTipo ? <ProgramasPorTipo personaId={personaId} /> : <Ruta personaId={personaId} />}</div>
    {/* La región existe desde el principio: un lector de pantalla anuncia el logro cuando el texto entra en ella. */}
    <p role="status" data-logro className={celebra && actual ? 'm2-camino-logro' : 'sr-only'}>
      {celebra && actual && <><span className="m2-logro-sello" aria-hidden="true"><Check size={16} weight="bold" /></span>{t.llegaste(actual.nombre)}</>}
    </p>
    <div className="m2-camino-paso" data-ancla="accion">
    {/* «All up to date» is its own moment and already says who has the request: there, only the action is added. */}
    {proofNext ? <>
      <p className="m2-camino-frase">{PROOF_COPY[lang].next}</p>
      <button type="button" className="mobile-action v-accion" onClick={() => ir('autorizaciones', 'proof:' + request.certificationId)}>
        {PROOF_COPY[lang].title}<CaretRight aria-hidden="true" size={18} />
      </button>
    </> : sigue && !(estaAlDia && enEspera && sigue.tipo === 'sigue') ? <QueSigue dato={sigue} /> : <>
    {estaAlDia ? <>
      <p className="m2-camino-frase m2-al-dia">{t.todoAlDia}</p>
      {fraseAlDia && <p className="m2-nota m2-camino-porque">{fraseAlDia}</p>}
    </> : <>
      <p className="m2-camino-frase">{m(paso.frase)}</p>
      {porQue && <p className="m2-nota m2-camino-porque">{m(porQue)}</p>}
    </>}
    {paso.accion && !enEspera && <button type="button" className="mobile-action v-accion"
      onClick={() => paso.accion!.destino === 'solicitar' ? abrir('solicitar') : irADestino(paso.accion!.destino, ir, abrir)}>
      {m(paso.accion.etiqueta)}<CaretRight aria-hidden="true" size={18} />
    </button>}
    {sigue && <QueSigue dato={sigue} soloAccion />}
    </>}
    </div>
  </Escena>;
}
