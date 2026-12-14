'use client';

// Portada del Inicio con la forma de /app (Secciones.tsx Inicio: .v-portada, .v-portada-texto y
// .v-crear-aporte; Uso directo de organic-ui.css). La ilustración de faena entra por --app-garden en el
// ::before de .v-portada, a la derecha y desvanecida hacia el papel: el texto queda sobre papel, no sobre
// la imagen. Una acción primaria y una secundaria, sin accesos redondos.
import { CaretRight } from '@phosphor-icons/react';
import { useLang } from '@/lib/i18n';

export default function Portada({ titulo, frase, primaria, secundaria }: {
  titulo: string;
  frase?: string;
  primaria?: { texto: string; alTocar: () => void };
  secundaria?: { texto: string; alTocar: () => void };
}) {
  const lang = useLang();
  return <section className="v-portada m2-portada-app" aria-labelledby="m2-portada-titulo">
    <div className="v-portada-texto">
      <h1 id="m2-portada-titulo" data-titulo-seccion tabIndex={-1}>{titulo}</h1>
      {frase && <p>{frase}</p>}
    </div>
    {(primaria || secundaria) && <nav className="v-crear-aporte" aria-label={lang === 'es' ? 'Acciones' : 'Actions'}>
      {primaria && <button type="button" className="mobile-action v-accion" onClick={primaria.alTocar}>{primaria.texto}<CaretRight aria-hidden="true" size={18} /></button>}
      {secundaria && <button type="button" className="mobile-secondary" onClick={secundaria.alTocar}>{secundaria.texto}<CaretRight aria-hidden="true" size={18} /></button>}
    </nav>}
  </section>;
}
