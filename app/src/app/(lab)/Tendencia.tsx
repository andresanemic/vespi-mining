'use client';

// Tendencia de seis meses en barras, legible por texto (una tabla oculta para lectores de pantalla y el
// valor del mes actual escrito). Portado de playground/patrones/18-apogee-revenue-hero/index.html:492-510
// (alto de cada barra = valor / máximo, transform-origin abajo), sin su paleta ni su retraso escalonado.
import { useLang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';

export default function Tendencia({ datos }: { datos: { mes: string; porcentaje: number }[] }) {
  const lang = useLang();
  const es = lang === 'es';
  return <figure className="m2-tendencia">
    <div className="m2-barras" aria-hidden="true">
      {datos.map((d, i) => <span key={d.mes} data-actual={i === datos.length - 1 || undefined} style={{ height: `${Math.max(6, d.porcentaje)}%` }} />)}
    </div>
    {es ? <figcaption className="m2-nota">Últimos seis meses: de {datos[0].porcentaje} % a {datos[datos.length - 1].porcentaje} %</figcaption>
      : <figcaption className="m2-nota">Last six months: from {datos[0].porcentaje}% to {datos[datos.length - 1].porcentaje}%</figcaption>}
    <table className="sr-only"><caption>{es ? 'Personal con autorización vigente por mes' : 'Staff with a valid authorization, by month'}</caption><tbody>
      {datos.map(d => <tr key={d.mes}><th scope="row">{mensaje(d.mes, lang)}</th><td>{es ? `${d.porcentaje} %` : `${d.porcentaje}%`}</td></tr>)}
    </tbody></table>
  </figure>;
}
