import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { connection } from 'next/server';
import { pickLang } from '@/lib/pick-lang';
import MineriaV2 from './MineriaV2';
import '../app/mobile.css';
import '../app/shell/receipt.css';
import './v2.css';

type Params = Promise<Record<string, string | string[] | undefined>>;
const uno = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor) ?? null;

// The first paint comes in the language the visitor will see after hydration: ?lang=, the saved choice, or the browser.
async function langOf(params: Record<string, string | string[] | undefined>) {
  const [jar, cabeceras] = await Promise.all([cookies(), headers()]);
  return pickLang(uno(params.lang), jar.get('vespi-lang')?.value, cabeceras.get('accept-language'));
}

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const lang = await langOf(await searchParams);
  return {
    title: lang === 'es' ? 'Vespi Minería' : 'Vespi Mining',
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function MineriaV2Page({ searchParams }: { searchParams: Params }) {
  await connection();
  const params = await searchParams;
  return <MineriaV2 lang={await langOf(params)} inicial={{
    rol: uno(params.rol), seccion: uno(params.seccion) ?? 'inicio', detalle: uno(params.detalle), verificar: uno(params.verificar),
  }} />;
}
