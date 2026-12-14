import type { Metadata } from 'next';
import { connection } from 'next/server';
import MineriaV2 from './MineriaV2';
import '../app/mobile.css';
import '../app/shell/receipt.css';
import './v2.css';

export const metadata: Metadata = {
  title: 'Vespi Minería',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

type Params = Promise<Record<string, string | string[] | undefined>>;
const uno = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor) ?? null;

export default async function MineriaV2Page({ searchParams }: { searchParams: Params }) {
  await connection();
  const params = await searchParams;
  return <MineriaV2 inicial={{
    rol: uno(params.rol), seccion: uno(params.seccion) ?? 'inicio', detalle: uno(params.detalle), verificar: uno(params.verificar),
  }} />;
}
