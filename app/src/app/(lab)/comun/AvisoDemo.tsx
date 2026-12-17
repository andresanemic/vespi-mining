'use client';

import { useLang, type Lang } from '@/lib/i18n';

const COPY: Record<Lang, string> = {
  es: 'Demostración en la red de pruebas de Stellar, con datos ficticios y fecha fija, 7 dic. 2026.',
  en: 'Stellar testnet demo with fictional data and a fixed date, Dec 7, 2026.',
};

export default function AvisoDemo() {
  return <p className="m2-demo" data-aviso-demo>{COPY[useLang()]}</p>;
}
