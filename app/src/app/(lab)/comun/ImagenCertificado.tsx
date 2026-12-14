'use client';

// El certificado como imagen. Pedido del dueño del producto: «Ocupa el
// mismo diseño/imagen que se genera de cuando uno descarga su perfil y lo que sea». Se dibuja con el lienzo de la
// tarjeta descargable (comun/lienzo.ts): el mismo fondo, el emblema del programa en el marco y las mismas tipografías,
// con el programa, el equipo, la persona, la fecha de validación, la vigencia y el número. La imagen lleva su texto
// alternativo completo, porque la hoja no lo repite a la vista. En Autorizaciones va como ficha que se lee
// y en el Perfil, en pequeño, dentro de su fila.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Recibo } from '@/lib/lab/three-step';
import { dia, nombre } from '../formato';
import { cargar, dibujarMarco, dibujarPiezas, dibujarTitulo, emblemaDe, lienzoDeTarjeta, terminar } from './lienzo';

type Datos = { programa: string; equipo: string; persona: string; validado: string; vence?: string; numero: string };

const sinUnion = (texto: string) => texto.replace(/\u2060/g, '');

function datosDe(recibo: Recibo, vence?: string): Datos {
  return {
    programa: recibo.programa, equipo: recibo.equipo, persona: nombre(recibo.alumnoId),
    validado: sinUnion(dia(recibo.pasos[2].fecha!)), vence: vence ? sinUnion(dia(vence)) : undefined, numero: 'VM-' + recibo.numero,
  };
}

export const textoAlternativo = (d: Datos) =>
  `Certificado ${d.numero}: ${d.programa} en ${d.equipo}, de ${d.persona}. Validado el ${d.validado}.${d.vence ? ` Vigente hasta el ${d.vence}.` : ''}`;

async function dibujarCertificado(d: Datos): Promise<Blob> {
  const lienzo = await lienzoDeTarjeta();
  const emblema = await cargar(emblemaDe(d.programa) ?? '').catch(() => null);
  dibujarMarco(lienzo, emblema, false);
  const y = dibujarTitulo(lienzo, d.programa, [d.equipo], d.persona);
  const datos = [{ suave: 'Validado', fuerte: d.validado }, ...(d.vence ? [{ suave: 'Vigente hasta', fuerte: d.vence }] : []), { suave: 'Certificado', fuerte: d.numero }];
  await dibujarPiezas(lienzo, datos.map(dato => ({ ...dato, suaveArriba: true })), y, datos.length);
  return terminar(lienzo);
}

// Una imagen por certificado, tema y datos: la miniatura y la hoja muestran la misma.
const hechas = new Map<string, Promise<string>>();
function imagenDe(clave: string, datos: Datos) {
  let promesa = hechas.get(clave);
  if (!promesa) {
    promesa = dibujarCertificado(datos).then(blob => URL.createObjectURL(blob));
    hechas.set(clave, promesa);
    promesa.catch(() => hechas.delete(clave));
  }
  return promesa;
}

// El tema de quien mira: la imagen se vuelve a dibujar de día o de noche cuando cambia.
function suscribirTema(oyente: () => void) {
  const observador = new MutationObserver(oyente);
  observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observador.disconnect();
}
const leerTema = () => document.documentElement.dataset.theme ?? '';

/** `hoja`: la imagen grande de la hoja; `ficha`: en la galería de Autorizaciones, legible y como contenido de su botón;
 * `miniatura`: en una fila del Perfil, junto al texto que ya la nombra. */
export type FormaCertificado = 'hoja' | 'ficha' | 'miniatura';

export default function ImagenCertificado({ recibo, vence, forma = 'hoja' }: { recibo: Recibo; vence?: string; forma?: FormaCertificado }) {
  const tema = useSyncExternalStore(suscribirTema, leerTema, () => null);
  const datos = datosDe(recibo, vence);
  const clave = JSON.stringify([datos, tema]);
  const [lista, setLista] = useState<{ clave: string; url: string } | null>(null);
  useEffect(() => {
    if (tema === null) return;
    let vigente = true;
    imagenDe(clave, JSON.parse(clave)[0] as Datos).then(url => { if (vigente) setLista({ clave, url }); }, () => {});
    return () => { vigente = false; };
  }, [clave, tema]);
  const url = lista?.clave === clave ? lista.url : null;
  const clase = { hoja: 'm2-certificado-imagen', ficha: 'm2-certificado-ficha', miniatura: 'm2-certificado-miniatura' }[forma];
  // En una fila, la miniatura acompaña al texto de la fila, que ya lo dice: va sin texto alternativo.
  const alt = forma === 'miniatura' ? '' : textoAlternativo(datos);
  // eslint-disable-next-line @next/next/no-img-element -- imagen dibujada en el navegador (blob:), no un archivo servido
  if (url) return <img className={clase} src={url} alt={alt} width={1080} height={1350} decoding="async" />;
  return forma === 'miniatura' ? <span className={clase} data-cargando aria-hidden="true" /> : <span className={clase} data-cargando role="img" aria-label={alt} />;
}
