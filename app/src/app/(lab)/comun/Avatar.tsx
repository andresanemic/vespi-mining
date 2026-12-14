'use client';

// Imagen de perfil: uno de los doce arquetipos de Vespi (public/stickers/arquetipos) o una foto propia
// reducida en el navegador a 320 px antes de guardarla. La tarjeta que la muestra vive en TarjetaPersona.tsx.
// Selector: botones con aria-pressed dentro de un grupo; el archivo se elige con un input real y su etiqueta.
import { Camera } from '@phosphor-icons/react';
import { useId, useRef, useState } from 'react';
import { ARQUETIPOS } from '@/lib/lab/v2/estado';
import type { Rol } from '@/lib/lab/three-step';
import Hoja from '../Hoja';
import { useLang } from '@/lib/i18n';
import { mensaje } from '@/lib/lab/v2/mensajes';
import { persona as buscarPersona } from '../formato';
import { useMaqueta } from '../useMaqueta';

const porDefecto: Record<Rol, string> = { operador: 'aprendiz', instructor: 'pistas', jefatura: 'coordinador' };
export const rutaArquetipo = (id: string) => {
  const fila = ARQUETIPOS.find(a => a[0] === id) ?? ARQUETIPOS[ARQUETIPOS.length - 1];
  return `/stickers/arquetipos/${fila[1]}-${fila[0]}.webp`;
};

export function Avatar({ personaId, tamano = 96 }: { personaId: string; tamano?: number }) {
  const { estado } = useMaqueta();
  const valor = estado.avatares[personaId] ?? porDefecto[buscarPersona(personaId)?.rol ?? 'operador'];
  // eslint-disable-next-line @next/next/no-img-element -- sticker local o foto guardada como data URL
  return <img className="m2-avatar" src={valor.startsWith('data:') ? valor : rutaArquetipo(valor)} alt="" width={tamano} height={tamano} decoding="async"
    data-foto={valor.startsWith('data:') || undefined} />;
}

/** Recorta al centro y reduce a 320 px; WebP si el navegador lo escribe, JPEG si no. */
async function reducir(archivo: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return '';
  const imagen = await createImageBitmap(archivo);
  const lado = Math.min(imagen.width, imagen.height);
  const recorte = [(imagen.width - lado) / 2, (imagen.height - lado) / 2, lado, lado, 0, 0, 320, 320] as const;
  // OffscreenCanvas codifica fuera del hilo de la interfaz; el lienzo común queda de respaldo.
  if (typeof OffscreenCanvas !== 'undefined') {
    const lienzo = new OffscreenCanvas(320, 320);
    lienzo.getContext('2d')?.drawImage(imagen, ...recorte);
    imagen.close();
    const blob = await lienzo.convertToBlob({ type: 'image/webp', quality: .86 }).catch(() => lienzo.convertToBlob({ type: 'image/jpeg', quality: .86 }));
    return new Promise<string>((listo, falla) => {
      const lector = new FileReader();
      lector.onload = () => listo(String(lector.result));
      lector.onerror = () => falla(lector.error);
      lector.readAsDataURL(blob);
    });
  }
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 320;
  lienzo.getContext('2d')?.drawImage(imagen, ...recorte);
  imagen.close();
  const webp = lienzo.toDataURL('image/webp', .86);
  return webp.startsWith('data:image/webp') ? webp : lienzo.toDataURL('image/jpeg', .86);
}

export function HojaAvatar({ personaId, onCerrar }: { personaId: string; onCerrar: () => void }) {
  const { estado, despachar } = useMaqueta();
  const id = useId();
  const actual = estado.avatares[personaId] ?? porDefecto[buscarPersona(personaId)?.rol ?? 'operador'];
  const elegir = (valor: string) => { if (despachar({ tipo: 'elegirAvatar', valor })) onCerrar(); };
  // Si la persona elige otra foto mientras la anterior se reduce, solo cuenta la última.
  const turno = useRef(0);
  const [leyendo, setLeyendo] = useState(false);
  const lang = useLang();
  const es = lang === 'es';
  return <Hoja titulo={es ? 'Imagen de perfil' : 'Profile picture'} animar onCerrar={onCerrar}>
    <div className="m2-avatares" role="group" aria-label={es ? 'Elegir una imagen' : 'Choose a picture'}>
      {ARQUETIPOS.map(([clave, , etiqueta]) => <button key={clave} type="button" aria-pressed={actual === clave} onClick={() => elegir(clave)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca */}
        <img src={rutaArquetipo(clave)} alt="" width={72} height={72} loading="lazy" decoding="async" />
        <span>{mensaje(etiqueta, lang)}</span>
      </button>)}
    </div>
    <div className="m2-acciones">
      <label className="m2-secundario m2-subir" htmlFor={id} aria-busy={leyendo || undefined}><Camera size={20} aria-hidden="true" />{leyendo ? (es ? 'Preparando la foto' : 'Preparing the photo') : (es ? 'Subir una foto' : 'Upload a photo')}</label>
      <input id={id} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
        onChange={async evento => {
          const archivo = evento.target.files?.[0];
          if (!archivo) return;
          const campo = evento.target;
          const mio = ++turno.current;
          setLeyendo(true);
          const foto = await reducir(archivo).catch(() => '');
          campo.value = '';
          if (mio !== turno.current) return;
          setLeyendo(false);
          elegir(foto);
        }} />
    </div>
  </Hoja>;
}
