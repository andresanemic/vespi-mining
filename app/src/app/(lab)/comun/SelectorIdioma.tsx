'use client';

import { useLang, setLang, type Lang } from '@/lib/i18n';

const NOMBRE: Record<Lang, string> = { en: 'English', es: 'Español' };
const COPY = {
  es: { idioma: 'Idioma' },
  en: { idioma: 'Language' },
} satisfies Record<Lang, { idioma: string }>;

/** Changes the language in place. A `?lang=` left in the address would bring the old one back on reload, so it goes. */
function cambiarIdioma(siguiente: Lang) {
  setLang(siguiente);
  const url = new URL(window.location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }
}

export default function IdiomaEnPanel() {
  const lang = useLang();
  const t = COPY[lang];
  return <div className="m2-idioma-panel">
    <span aria-hidden="true">{t.idioma}</span>
    <div className="m2-segmentado m2-idioma" role="radiogroup" aria-label={t.idioma}>
      {(['en', 'es'] as const).map(opcion => <label key={opcion} data-activo={opcion === lang || undefined}>
        <input type="radio" name="m2-idioma" lang={opcion} checked={opcion === lang} onChange={() => cambiarIdioma(opcion)} aria-label={NOMBRE[opcion]} />
        <span lang={opcion} aria-hidden="true">{opcion.toUpperCase()}</span>
      </label>)}
    </div>
  </div>;
}
