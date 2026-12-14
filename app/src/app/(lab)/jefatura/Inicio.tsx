'use client';

// Inicio de la jefatura: una sola señal, la del día, con los números que la
// explican y «Revisar». Debajo, lo que espera su firma y su revisión. La cifra del área, las listas y la ruta viven
// en Equipo. El saludo dice el área; la abeja de la lupa acompaña la señal.
// Reemplaza un Inicio anterior de cifra y dos listas.
import { porRevisar } from '@/lib/lab/v2/calidad';
import { muestraBienvenida, preguntaPrimeraVez } from '@/lib/lab/v2/guia';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { alDia, pendientes } from '@/lib/lab/v2/indicadores';
import { Escena } from '../comun/Camino';
import { SenalDelDia, useSenales } from '../comun/Senal';
import FilaEstado from '../FilaEstado';
import { siguienteRol } from '@/lib/lab/three-step';
import { persona as buscarPersona, resumenNombres } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';

const es = {
  area: (area: string) => <>Área <span className="m2-acento">{area}</span></>, alDia: 'El área tiene todo al día.', sinSenales: 'El área no tiene señales por revisar.',
  pendientes: 'Pendientes', porValidar: 'Por validar', calidad: 'Revisión de calidad', nada: 'No tienes certificados por validar ni por revisar.',
};
const en: typeof es = {
  area: (area: string) => <><span className="m2-acento">{area}</span> area</>, alDia: 'The area is all up to date.', sinSenales: 'The area has no signals to review.',
  pendientes: 'To do', porValidar: 'To validate', calidad: 'Quality review', nada: 'You have no certificates to validate or review.',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Inicio() {
  const { estado, personaId, ir, lista } = useMaqueta();
  const area = buscarPersona(personaId)?.area ?? 'Transporte';
  const { senales, revisadas } = useSenales();
  const lang = useLang();
  const t = COPY[lang];
  const porValidar = pendientes(estado, 'jefatura', personaId).find(f => f.clave === 'por-validar')?.cantidad ?? 0;
  const revisar = porRevisar(personaId, estado);
  const enCalidad = revisar.length;
  const esperan = estado.recibos.filter(r => siguienteRol(r) === 'jefatura' && buscarPersona(r.alumnoId)?.area === area && !estado.cierres.some(c => c.reciboId === r.id));
  const estaAlDia = lista && alDia(personaId, 'jefatura', estado, FECHA_MAQUETA) && !senales.length;
  const enFranja = preguntaPrimeraVez(personaId, estado) || muestraBienvenida(personaId, estado);
  return <>
    <Escena titulo="m2-portada-titulo" abeja={enFranja ? undefined : senales.length ? 'senal' : 'pausa'} corta alDia={estaAlDia}>
      <h1 id="m2-portada-titulo" data-titulo-seccion data-ancla="titulo" tabIndex={-1}>{t.area(etiqueta('area', area, lang))}</h1>
      <SenalDelDia />
      {!senales.length && <p className={'m2-camino-frase' + (estaAlDia ? ' m2-al-dia' : '')} data-ancla={revisadas.length ? undefined : 'protagonista'}>{estaAlDia ? t.alDia : t.sinSenales}</p>}
    </Escena>
    <section className="v-bloque" aria-labelledby="m2-esperan" data-ancla="accion">
      <h2 id="m2-esperan">{t.pendientes}</h2>
      {porValidar + enCalidad > 0 ? <ul className="v-filas">
        {porValidar > 0 && <li className="v-fila" data-turno="me-toca"><FilaEstado marca="pendiente" texto={t.porValidar} nota={resumenNombres(esperan.map(r => r.alumnoId), lang)} cifra={porValidar} alTocar={() => ir('validar')} /></li>}
        {enCalidad > 0 && <li className="v-fila"><FilaEstado marca="neutra" texto={t.calidad} nota={resumenNombres(revisar.map(r => r.alumnoId), lang)} cifra={enCalidad} alTocar={() => ir('validar')} /></li>}
      </ul> : <p className="v-vacio">{t.nada}</p>}
    </section>
    <Accesos ids={['anuncios']} />
  </>;
}
