// Server-safe: page.tsx calls it to paint the first frame in the visitor's language. The client store lives in i18n.ts.
export type PickedLang = 'en' | 'es';

/** Picks the initial language the way the inline script does: ?lang=, then the saved choice, then the browser. */
export function pickLang(query: string | null | undefined, saved: string | null | undefined, acceptLanguage: string | null | undefined): PickedLang {
  if (query === 'es' || query === 'en') return query;
  if (saved === 'es' || saved === 'en') return saved;
  return /^es\b/i.test((acceptLanguage ?? '').trim()) ? 'es' : 'en';
}
