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

const frase = (alDia: number, total: number) => total ? `${alDia} de ${total} personas con todo vigente` : 'Sin datos';

/** La cifra del área: grande, sola y en la tipografía de títulos, con su frase debajo. */
export function CifraArea({ area }: { area: Persona['area'] }) {
  const { estado, personaId } = useMaqueta();
  const { senales } = useSenales();
  const { alDia, total, porcentaje } = cifraArea(estado, area, FECHA_MAQUETA);
  // Una frase que lee el conjunto, sin repetir ninguna señal de la lista: cuánto hay por revisar y por validar.
  const porValidar = pendientes(estado, 'jefatura', personaId).find(f => f.clave === 'por-validar')?.cantidad ?? 0;
  const partes = [senales.length ? cuenta(senales.length, 'señal por revisar', 'señales por revisar') : '', porValidar ? cuenta(porValidar, 'certificado por validar', 'certificados por validar') : ''].filter(Boolean);
  const lectura = partes.length ? `Hoy: ${partes.join(' y ')}.` : 'Hoy no hay nada por revisar ni por validar.';
  return <section className="m2-panel-cifra" aria-label={'Área ' + area}>
    <div className="m2-panel-cifra-numero">
      <p className="m2-cifra-protagonista">{porcentaje === null ? 'Sin datos' : <>{porcentaje}<span> %</span></>}</p>
      <p className="m2-panel-cifra-frase">{frase(alDia, total)}</p>
      <p className="m2-nota">{lectura}</p>
    </div>
    <Tendencia datos={[...tendenciaV2, { mes: 'Diciembre', porcentaje: porcentaje ?? 0 }]} />
  </section>;
}

/** Las cuatro áreas sobre una grilla: la propia, más grande, con sus grupos; las otras, solo en cifras. */
export function MosaicoAreas({ propia }: { propia: Persona['area'] }) {
  const { estado, abrir } = useMaqueta();
  const orden = [propia, ...areas.filter(a => a !== propia)];
  return <section className="v-bloque" aria-labelledby="m2-areas">
    <h2 id="m2-areas">Áreas</h2>
    <div className="m2-mosaico">
      {orden.map(area => {
        const { alDia, total, porcentaje } = cifraArea(estado, area, FECHA_MAQUETA);
        const e = embudo(estado, area);
        return <article key={area} className="m2-area" data-area={area} data-propia={area === propia || undefined}>
          <h3>{area}</h3>
          <p className="m2-area-cifra"><strong>{alDia} de {total}</strong> al día</p>
          <span className="m2-barra" aria-hidden="true"><span style={{ width: `${porcentaje ?? 0}%` }} /></span>
          <dl className="m2-area-embudo" aria-label={'Solicitudes de ' + area}>
            <div><dt>Solicitadas</dt><dd>{e.solicitada}</dd></div>
            <div><dt>Certificadas</dt><dd>{e.certificada}</dd></div>
            <div><dt>Validadas</dt><dd>{e.validada}</dd></div>
            {area === propia && <div><dt>Cerradas con motivo</dt><dd>{Object.values(e.cerradas).reduce((a, b) => a + b, 0)}</dd></div>}
          </dl>
          {area === propia && <ul className="m2-area-grupos">{grupos(estado, area).map(g => <li key={g.grupo}>
            <button type="button" className="m2-texto" onClick={() => abrir('grupo:' + g.grupo)}>
              Grupo {g.grupo}<span className="m2-nota">{g.conAutorizacion} de {g.personas}</span><CaretRight size={14} aria-hidden="true" />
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
  return <section className="v-bloque" aria-labelledby="m2-atencion">
    <div className="v-bloque-cabecera"><h2 id="m2-atencion">Requiere atención{senales.length > 0 && <span className="v-cuenta">{senales.length}</span>}</h2></div>
    {/* Filas de la app: la frase de título, su porqué debajo y la fila entera se toca. */}
    {senales.length ? <ul className="v-filas">{senales.map(s => <li key={s.id} className="v-fila m2-senal-fila">
      <FilaEstado marca="neutra" texto={s.frase} nota={s.porQue} alTocar={() => revisar(s)} />
    </li>)}</ul> : <p className="v-vacio">Nada requiere atención.</p>}
  </section>;
}

/** Las personas del área en cada etapa, con nombre, en orden de grupo y nombre. Tocar una abre su ficha. */
export function PersonasPorEtapa({ area }: { area: Persona['area'] }) {
  const { estado, abrir } = useMaqueta();
  const porTipo = useVistaProgramas() === 'tipo';
  // Por tipo, una persona aparece en cada programa que tiene; en ruta, en su etapa más alta.
  const lista: Record<string, { id: string; nombre: string; grupo: number }[]> = porTipo ? personasPorPrograma(estado, area) : personasPorEstacion(estado, area);
  const columnas = [...ESTACIONES.map((id, i) => ({ id: id as string, nombre: programasV2[i] as string })), ...(porTipo ? [] : [{ id: 'sinEstacion', nombre: 'Aún sin programas' }])];
  return <section className="v-bloque" aria-labelledby="m2-etapas-area">
    <div className="m2-con-ayuda"><h2 id="m2-etapas-area">Personas por programa</h2>{!porTipo && <Ayuda clave="etapa" />}</div>
    {!porTipo && <RutaArea area={area} soloRiel />}
    <div className="m2-etapas-area">
      {columnas.filter(c => lista[c.id].length > 0).map(c => <div key={c.id} className="m2-etapa">
        <h3>{c.nombre}</h3>
        <ul className="m2-etapa-personas">{lista[c.id].map(p => <li key={p.id} data-grupo={p.grupo}>
          <button type="button" className="m2-etapa-persona" onClick={() => abrir('persona:' + p.id)}><span>{p.nombre}</span><small>Grupo {p.grupo}</small><CaretRight aria-hidden="true" size={14} /></button>
        </li>)}</ul>
      </div>)}
    </div>
  </section>;
}
