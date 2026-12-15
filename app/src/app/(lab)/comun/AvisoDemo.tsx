'use client';

// The demo notice: one small line above the title, on the sign-in and on every sheet that signs or pays (form
// 7B). It is the one exception to the rule that a screen never says it is not real; it does not say «mock» and
// it is not repeated on the same screen. On the sign-in it adds, from the start, that any email and code work.
import { useLang, type Lang } from '@/lib/i18n';

const COPY: Record<Lang, { linea: string; ingreso: string }> = {
  es: {
    linea: 'Demostración en la red de pruebas de Stellar, con datos ficticios y fecha fija, 7 dic. 2026.',
    ingreso: 'Sirve cualquier correo y cualquier código.',
  },
  en: {
    linea: 'Stellar testnet demo with fictional data and a fixed date, Dec 7, 2026.',
    ingreso: 'Any email and any code work.',
  },
};

export default function AvisoDemo({ ingreso = false }: { ingreso?: boolean }) {
  const t = COPY[useLang()];
  return <p className="m2-demo" data-aviso-demo>{t.linea}{ingreso && <> {t.ingreso}</>}</p>;
}
