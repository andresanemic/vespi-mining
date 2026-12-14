'use client';

// La tarjeta de la persona: protagonista del Perfil. Su imagen, su nombre, su
// cargo, su etapa y sus medallas, y la puede descargar como imagen. En pantalla va sobre papel, sin escena: el
// Perfil es una pantalla de trabajo. La imagen descargada sí lleva la escena de la faena, porque sale de la
// app como un objeto propio. Qué lleva y qué no lo decide `datosTarjeta` (lib/lab/v2/tarjeta.ts): nunca un campo que
// la persona tenga en privado.
// Referencias, solo estructura: la tarjeta de personaje de Stellar Oddity y la ficha de un lugar de La Liste (un
// retrato, un nombre grande, pocas señas y una sola acción). No se copia marca, arte ni código.
import { DownloadSimple } from '@phosphor-icons/react';
import { useState } from 'react';
import { ESTACIONES, lugar, lugarDe, lugarPorTipo } from '@/lib/lab/v2/camino';
import { programasV2 } from '@/lib/lab/v2/datos';
import { datosTarjeta, textoHojaTarjeta, type Tarjeta } from '@/lib/lab/v2/tarjeta';
import { EMBLEMAS } from '../arte';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';
import { cargar, dibujarMarco, dibujarPiezas, dibujarTitulo, lienzoDeTarjeta, terminar } from './lienzo';
import Hoja from '../Hoja';
import { useMaqueta } from '../useMaqueta';
import Ayuda from './Ayuda';
import { Avatar, HojaAvatar, rutaArquetipo } from './Avatar';
import { useVistaProgramas } from './vistaProgramas';

/** Dibuja la tarjeta en el lienzo de la tarjeta descargable (comun/lienzo.ts) y la entrega como PNG. El fondo es el
 * arte aprobado para la tarjeta: la faena arriba y papel quieto abajo, de día o de noche según el tema de
 * quien la descarga. Abajo, las medallas ocupan el espacio como piezas con el emblema de su programa.
 */
async function dibujar(tarjeta: Tarjeta, lugar: string, lang: Lang): Promise<Blob> {
  const lienzo = await lienzoDeTarjeta();
  const foto = tarjeta.imagen.startsWith('data:');
  const retrato = await cargar(foto ? tarjeta.imagen : rutaArquetipo(tarjeta.imagen)).catch(() => null);
  dibujarMarco(lienzo, retrato, foto);
  // The drawn text speaks the language of the screen, like the card on the page.
  const y = dibujarTitulo(lienzo, tarjeta.nombre, [etiqueta('cargo', tarjeta.cargo, lang), mensaje(tarjeta.linea, lang)], lugar || undefined);
  const medallas = tarjeta.medallas.slice(0, 6);
  await dibujarPiezas(lienzo, medallas.map(m => { const [programa, equipo] = m.split(' · '); return { emblema: EMBLEMAS[programa] ?? '', fuerte: programa, suave: etiqueta('equipo', equipo ?? '', lang) }; }), y, medallas.length === 1 ? 1 : 2);
  return terminar(lienzo, lang === 'es' ? 'Vespi Minería' : 'Vespi Mining');
}

const nombreArchivo = (nombre: string) => 'tarjeta-' + nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';

const es = {
  tuTarjeta: 'Tu tarjeta', tarjetaDe: (nombre: string) => 'Tarjeta de ' + nombre, medallas: 'Medallas', descargarTarjeta: 'Descargar tarjeta',
  cambiarImagen: 'Cambiar imagen', descargar: 'Descargar', error: 'No se pudo crear la imagen. Inténtalo de nuevo.',
};
const en: typeof es = {
  tuTarjeta: 'Your card', tarjetaDe: (nombre: string) => nombre + '’s card', medallas: 'Medals', descargarTarjeta: 'Download card',
  cambiarImagen: 'Change picture', descargar: 'Download', error: 'The image could not be created. Try again.',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function TarjetaPersona({ personaId }: { personaId: string }) {
  const { estado, personaId: propia } = useMaqueta();
  const [hoja, setHoja] = useState<'imagen' | 'descargar' | null>(null);
  const [error, setError] = useState('');
  const [ocupada, setOcupada] = useState(false);
  const porTipo = useVistaProgramas() === 'tipo';
  const lang = useLang();
  const t = COPY[lang];
  const m = (texto: string) => mensaje(texto, lang);
  const tarjeta = datosTarjeta(personaId, estado);
  if (!tarjeta) return null;
  const esPropia = personaId === propia;
  const { texto, etapas } = lugar(personaId, estado);
  const tipo = lugarPorTipo(personaId, estado);
  const alcanzadas = ESTACIONES.map((_, i) => tarjeta.etapa !== null && i <= programasV2.indexOf(tarjeta.etapa as typeof programasV2[number]));
  async function descargar() {
    if (!tarjeta) return;
    setOcupada(true); setError('');
    try {
      const blob = await dibujar(tarjeta, !tarjeta.etapa ? '' : porTipo ? m(tipo.texto) : `${m(texto)} · ${m(etapas)}`, lang);
      const enlace = document.createElement('a');
      enlace.href = URL.createObjectURL(blob);
      enlace.download = nombreArchivo(tarjeta.nombre);
      document.body.append(enlace);
      enlace.click();
      enlace.remove();
      window.setTimeout(() => URL.revokeObjectURL(enlace.href), 4000);
      setHoja(null);
    } catch {
      setError(t.error);
    } finally { setOcupada(false); }
  }
  return <section className="m2-tarjeta-persona" aria-label={esPropia ? t.tuTarjeta : t.tarjetaDe(tarjeta.nombre)}>
    <div className="m2-tarjeta-persona-cabeza">
      <Avatar personaId={personaId} tamano={132} />
      <div className="m2-tarjeta-persona-nombre">
        <h1 data-titulo-seccion tabIndex={-1}>{tarjeta.nombre}</h1>
        <p className="m2-nota">{[etiqueta('cargo', tarjeta.cargo, lang), m(tarjeta.linea)].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
    {tarjeta.etapa && porTipo && <p className="m2-perfil-lugar"><strong>{m(esPropia ? tipo.texto : tipo.lista)}</strong></p>}
    {tarjeta.etapa && !porTipo && <div className="m2-tarjeta-persona-etapa">
      <p className="m2-perfil-lugar"><strong>{m(esPropia ? texto : lugarDe(personaId, estado))}</strong>{/* El signo viaja con la última palabra y nunca queda solo en una línea, como en Beneficios. */}<span className="m2-junto m2-con-signo">{m(etapas)}<Ayuda clave="etapa" /></span></p>
      <ol className="m2-tarjeta-persona-ruta" aria-hidden="true">{programasV2.map((programa, i) =>
        <li key={programa} data-alcanzada={alcanzadas[i] || undefined} data-actual={programa === tarjeta.etapa || undefined}><span />{programa}</li>)}</ol>
    </div>}
    {tarjeta.medallas.length > 0 && <ul className="m2-tarjeta-persona-medallas" aria-label={t.medallas}>
      {tarjeta.medallas.map(m => { const [programa, equipo] = m.split(' · '); return <li key={m}>
        {/* eslint-disable-next-line @next/next/no-img-element -- emblema local de la marca, aprobado (arte/index.ts) */}
        <img src={EMBLEMAS[programa]} alt="" width={52} height={52} decoding="async" />
        <span><strong>{programa}</strong><small>{etiqueta('equipo', equipo, lang)}</small></span>
      </li>; })}
    </ul>}
    {esPropia && <div className="m2-tarjeta-persona-acciones">
      <button type="button" className="m2-secundario" onClick={() => setHoja('descargar')}><DownloadSimple size={20} aria-hidden="true" />{t.descargarTarjeta}</button>
      <button type="button" className="m2-texto" onClick={() => setHoja('imagen')}>{t.cambiarImagen}</button>
    </div>}
    {hoja === 'imagen' && <HojaAvatar personaId={personaId} onCerrar={() => setHoja(null)} />}
    {hoja === 'descargar' && <Hoja titulo={t.descargarTarjeta} animar onCerrar={() => setHoja(null)}>
      {textoHojaTarjeta(personaId, estado).map(parrafo => <p key={parrafo}>{m(parrafo)}</p>)}
      {error && <p className="m2-error" role="alert">{error}</p>}
      <button type="button" className="mobile-action" aria-busy={ocupada || undefined} disabled={ocupada} onClick={descargar}>{t.descargar}</button>
    </Hoja>}
  </section>;
}
