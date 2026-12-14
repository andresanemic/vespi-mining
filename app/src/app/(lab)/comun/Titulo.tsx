import type { ReactNode } from 'react';

/** Título de sección: recibe el foco al cambiar de pestaña, como #mobile-heading en /app. */
export default function Titulo({ children, sobre, bajo, ayuda }: { children: ReactNode; sobre?: ReactNode; bajo?: ReactNode; ayuda?: ReactNode }) {
  return <header className="m2-titulo">
    {sobre && <p className="m2-sobrelinea">{sobre}</p>}
    {ayuda ? <div className="m2-con-ayuda"><h1 data-titulo-seccion tabIndex={-1}>{children}</h1>{ayuda}</div>
      : <h1 data-titulo-seccion tabIndex={-1}>{children}</h1>}
    {bajo && <p className="m2-entrada">{bajo}</p>}
  </header>;
}
