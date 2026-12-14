'use client';

// Tendencia de seis meses en barras, legible por texto (una tabla oculta para lectores de pantalla y el
// valor del mes actual escrito). Portado de playground/patrones/18-apogee-revenue-hero/index.html:492-510
// (alto de cada barra = valor / máximo, transform-origin abajo), sin su paleta ni su retraso escalonado.
export default function Tendencia({ datos }: { datos: { mes: string; porcentaje: number }[] }) {
  return <figure className="m2-tendencia">
    <div className="m2-barras" aria-hidden="true">
      {datos.map((d, i) => <span key={d.mes} data-actual={i === datos.length - 1 || undefined} style={{ height: `${Math.max(6, d.porcentaje)}%` }} />)}
    </div>
    <figcaption className="m2-nota">Últimos seis meses: de {datos[0].porcentaje} % a {datos[datos.length - 1].porcentaje} %</figcaption>
    <table className="sr-only"><caption>Personal con autorización vigente por mes</caption><tbody>
      {datos.map(d => <tr key={d.mes}><th scope="row">{d.mes}</th><td>{d.porcentaje} %</td></tr>)}
    </tbody></table>
  </figure>;
}
