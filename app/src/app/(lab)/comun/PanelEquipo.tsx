'use client';

// El panel de Equipo: una cifra protagonista con la frase que la
// traduce, las cuatro áreas como mosaico, lo que requiere atención y las personas por etapa. La jefatura ve con
// nombre a su área; de las otras tres, solo cifras. Ninguna lista ordena personas de mejor a peor: van por grupo y
// nombre. El panel se lee: no compite con una acción principal.
// Referencias, solo estructura: La Liste (cifra sola en la tipografía de títulos con su frase; mosaico sobre grilla;
// el color clasifica), el panel de salud (cifra y «necesita tu atención») y el de robots (una línea que lee el
// conjunto, sin su rótulo de «IA»). No se copia marca, arte, paleta ni código.
import { CaretRight } from '@phosphor-icons/react';
import { ESTACIONES, personasPorEstacion, personasPorPrograma } from '@/lib/lab/v2/camino';
import { areas, FECHA_MAQUETA, programasV2, tendenciaV2 } from '@/lib/lab/v2/datos';
import { cifraArea, embudo, grupos, pendientes } from '@/lib/lab/v2/indicadores';
import type { Persona } from '@/lib/lab/three-step';
import Ayuda from './Ayuda';
import { RutaArea } from './Camino';
import { useVistaProgramas } from './vistaProgramas';
import { useRevisar, useSenales } from './Senal';
import FilaEstado from '../FilaEstado';
import { cuenta } from '../formato';
import Tendencia from '../Tendencia';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

const frase = (alDia: number, total: number) => total ? `${alDia} de ${total} personas con todo vigente` : 'Sin datos';
const es = {
  frase, senal: 'señal por revisar', senales: 'señales por revisar', certificado: 'certificado por validar', certificados: 'certificados por validar',
  hoy: (partes: string[]) => `Hoy: ${partes.join(' y ')}.`, nada: 'Hoy no hay nada por revisar ni por validar.', area: (area: string) => 'Área ' + area,
  sinDatos: 'Sin datos', porciento: ' %', diciembre: 'Diciembre', areas: 'Áreas', alDia: (alDia: number, total: number) => <><strong>{alDia} de {total}</strong> al día</>,
  solicitudesDe: (area: string) => 'Solicitudes de ' + area, solicitadas: 'Solicitadas', certificadas: 'Certificadas', validadas: 'Validadas', cerradas: 'Cerradas con motivo',
  grupo: (g: number) => <>Grupo {g}</>, deN: (a: number, b: number) => `${a} de ${b}`, atencion: 'Requiere atención', nadaAtencion: 'Nada requiere atención.',
  sinProgramas: 'Aún sin programas', porPrograma: 'Personas por programa', grupoN: (g: number) => <>Grupo {g}</>,
};
const en: typeof es = {
  frase: (alDia: number, total: number) => total ? `${alDia} of ${total} people with everything valid` : 'No data',
  senal: 'signal to review', senales: 'signals to review', certificado: 'certificate to validate', certificados: 'certificates to validate',
  hoy: (partes: string[]) => `Today: ${partes.join(' and ')}.`, nada: 'Nothing to review or validate today.', area: (area: string) => area + ' area',
  sinDatos: 'No data', porciento: '%', diciembre: 'Diciembre', areas: 'Areas', alDia: (alDia: number, total: number) => <><strong>{alDia} of {total}</strong> up to date</>,
  solicitudesDe: (area: string) => 'Requests in ' + area, solicitadas: 'Requested', certificadas: 'Certified', validadas: 'Validated', cerradas: 'Closed with a reason',
  grupo: (g: number) => <>Group {g}</>, deN: (a: number, b: number) => `${a} of ${b}`, atencion: 'Needs attention', nadaAtencion: 'Nothing needs attention.',
  sinProgramas: 'No programs yet', porPrograma: 'People by program', grupoN: (g: number) => <>Group {g}</>,
};
const COPY: Record<Lang, typeof es> = { es, en };

/** La cifra del área: grande, sola y en la tipografía de títulos, con su frase debajo. */
export function CifraArea({ area }: { area: Persona['area'] }) {
  const { estado, personaId } = useMaqueta();
  const { senales } = useSenales();
  const lang = useLang();
  const t = COPY[lang];
  const { alDia, total, porcentaje } = cifraArea(estado, area, FECHA_MAQUETA);
  // Una frase que lee el conjunto, sin repetir ninguna señal de la lista: cuánto hay por revisar y por validar.
  const porValidar = pendientes(estado, 'jefatura', personaId).find(f => f.clave === 'por-validar')?.cantidad ?? 0;
  const partes = [senales.length ? cuenta(senales.length, t.senal, t.senales) : '', porValidar ? cuenta(porValidar, t.certificado, t.certificados) : ''].filter(Boolean);
  const lectura = partes.length ? t.hoy(partes) : t.nada;
  return <section className="m2-panel-cifra" aria-label={t.area(etiqueta('area', area, lang))}>
    <div className="m2-panel-cifra-numero">
      <p className="m2-cifra-protagonista">{porcentaje === null ? t.sinDatos : <>{porcentaje}<span>{t.porciento}</span></>}</p>
      <p className="m2-panel-cifra-frase">{t.frase(alDia, total)}</p>
      <p className="m2-nota">{lectura}</p>
    </div>
    <Tendencia datos={[...tendenciaV2, { mes: 'Diciembre', porcentaje: porcentaje ?? 0 }]} />
  </section>;
}

/** Las cuatro áreas sobre una grilla: la propia, más grande, con sus grupos; las otras, solo en cifras. */
export function MosaicoAreas({ propia }: { propia: Persona['area'] }) {
  const { estado, abrir } = useMaqueta();
  const orden = [propia, ...areas.filter(a => a !== propia)];
  const lang = useLang();
  const t = COPY[lang];
  return <section className="v-bloque" aria-labelledby="m2-areas">
    <h2 id="m2-areas">{t.areas}</h2>
    <div className="m2-mosaico">
      {orden.map(area => {
        const { alDia, total, porcentaje } = cifraArea(estado, area, FECHA_MAQUETA);
        const e = embudo(estado, area);
        return <article key={area} className="m2-area" data-area={area} data-propia={area === propia || undefined}>
          <h3>{etiqueta('area', area, lang)}</h3>
          <p className="m2-area-cifra">{t.alDia(alDia, total)}</p>
          <span className="m2-barra" aria-hidden="true"><span style={{ width: `${porcentaje ?? 0}%` }} /></span>
          <dl className="m2-area-embudo" aria-label={t.solicitudesDe(etiqueta('area', area, lang))}>
            <div><dt>{t.solicitadas}</dt><dd>{e.solicitada}</dd></div>
            <div><dt>{t.certificadas}</dt><dd>{e.certificada}</dd></div>
            <div><dt>{t.validadas}</dt><dd>{e.validada}</dd></div>
            {area === propia && <div><dt>{t.cerradas}</dt><dd>{Object.values(e.cerradas).reduce((a, b) => a + b, 0)}</dd></div>}
          </dl>
          {area === propia && <ul className="m2-area-grupos">{grupos(estado, area).map(g => <li key={g.grupo}>
            <button type="button" className="m2-texto" onClick={() => abrir('grupo:' + g.grupo)}>
              {t.grupo(g.grupo)}<span className="m2-nota">{t.deN(g.conAutorizacion, g.personas)}</span><CaretRight size={14} aria-hidden="true" />
            </button>
          </li>)}</ul>}
        </article>;
      })}
    </div>
  </section>;
}

/** Lo que la app señala del área, cada señal con su porqué y con nombre. «Revisar» lleva a su lugar. */
export function RequiereAtencion() {
  const { senales } = useSenales();
  const revisar = useRevisar();
  const lang = useLang();
  const t = COPY[lang];
  return <section className="v-bloque" aria-labelledby="m2-atencion">
    <div className="v-bloque-cabecera"><h2 id="m2-atencion">{t.atencion}{senales.length > 0 && <span className="v-cuenta">{senales.length}</span>}</h2></div>
    {/* Filas de la app: la frase de título, su porqué debajo y la fila entera se toca. */}
    {senales.length ? <ul className="v-filas">{senales.map(s => <li key={s.id} className="v-fila m2-senal-fila">
      <FilaEstado marca="neutra" texto={mensaje(s.frase, lang)} nota={mensaje(s.porQue, lang)} alTocar={() => revisar(s)} />
    </li>)}</ul> : <p className="v-vacio">{t.nadaAtencion}</p>}
  </section>;
}

/** Las personas del área en cada etapa, con nombre, en orden de grupo y nombre. Tocar una abre su ficha. */
export function PersonasPorEtapa({ area }: { area: Persona['area'] }) {
  const { estado, abrir } = useMaqueta();
  const porTipo = useVistaProgramas() === 'tipo';
  const lang = useLang();
  const t = COPY[lang];
  // Por tipo, una persona aparece en cada programa que tiene; en ruta, en su etapa más alta.
  const lista: Record<string, { id: string; nombre: string; grupo: number }[]> = porTipo ? personasPorPrograma(estado, area) : personasPorEstacion(estado, area);
  const columnas = [...ESTACIONES.map((id, i) => ({ id: id as string, nombre: programasV2[i] as string })), ...(porTipo ? [] : [{ id: 'sinEstacion', nombre: t.sinProgramas }])];
  return <section className="v-bloque" aria-labelledby="m2-etapas-area">
    <div className="m2-con-ayuda"><h2 id="m2-etapas-area">{t.porPrograma}</h2>{!porTipo && <Ayuda clave="etapa" />}</div>
    {!porTipo && <RutaArea area={area} soloRiel />}
    <div className="m2-etapas-area">
      {columnas.filter(c => lista[c.id].length > 0).map(c => <div key={c.id} className="m2-etapa">
        <h3>{c.nombre}</h3>
        <ul className="m2-etapa-personas">{lista[c.id].map(p => <li key={p.id} data-grupo={p.grupo}>
          <button type="button" className="m2-etapa-persona" onClick={() => abrir('persona:' + p.id)}><span>{p.nombre}</span><small>{t.grupoN(p.grupo)}</small><CaretRight aria-hidden="true" size={14} /></button>
        </li>)}</ul>
      </div>)}
    </div>
  </section>;
}
