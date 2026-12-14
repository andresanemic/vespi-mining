'use client';

// El lienzo de la tarjeta descargable
// 1080 × 1350, el fondo aprobado de día o de noche, sus colores, sus tipografías, el marco cuadrado y las
// piezas de las medallas. Lo usan la tarjeta de la persona y el certificado
// Un solo lienzo: el certificado no lo duplica.
import { EMBLEMAS, FONDOS_TARJETA } from '../arte';

export const ANCHO = 1080;
export const ALTO = 1350;
/** Margen lateral y ancho útil del lienzo. */
export const X0 = 88;
export const UTIL = ANCHO - X0 * 2;
/** El marco cuadrado: el retrato en la tarjeta, el emblema del programa en el certificado. */
export const MARCO = { y: 250, lado: 280 } as const;

export const cargar = (src: string) => new Promise<HTMLImageElement>((listo, falla) => {
  const imagen = new Image();
  imagen.onload = () => listo(imagen);
  imagen.onerror = () => falla(new Error('No se pudo cargar ' + src));
  imagen.src = src;
});

/** Parte un texto en líneas que caben en `ancho`, sin cortar palabras. */
export function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const salida: string[] = [];
  let actual = '';
  for (const palabra of texto.split(' ')) {
    const prueba = actual ? actual + ' ' + palabra : palabra;
    if (actual && ctx.measureText(prueba).width > ancho) { salida.push(actual); actual = palabra; } else actual = prueba;
  }
  if (actual) salida.push(actual);
  return salida;
}

export type Lienzo = {
  lienzo: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  titulos: string;
  cuerpo: string;
  noche: boolean;
  color: { papel: string; tinta: string; apagado: string; pieza: string; borde: string; marco: string; fondoMarco: string };
};

/** El lienzo con su fondo ya pintado, de día o de noche según el tema de quien lo mira. */
export async function lienzoDeTarjeta(): Promise<Lienzo> {
  const estilo = getComputedStyle(document.querySelector('.m2') ?? document.body);
  const familia = (token: string, respaldo: string) => estilo.getPropertyValue(token).trim() || respaldo;
  const noche = document.documentElement.dataset.theme === 'dark';
  const color = noche
    ? { papel: '#2C1F1B', tinta: '#F5E2C4', apagado: '#CDBBA0', pieza: 'rgba(245, 226, 196, .09)', borde: 'rgba(245, 226, 196, .22)', marco: '#2C1F1B', fondoMarco: '#3A2B25' }
    : { papel: '#F7E6CF', tinta: '#3D3225', apagado: '#6A5C49', pieza: 'rgba(255, 252, 244, .78)', borde: 'rgba(61, 50, 37, .14)', marco: '#FFFBF2', fondoMarco: '#F3E3BF' };
  await document.fonts.ready;
  const lienzo = document.createElement('canvas');
  lienzo.width = ANCHO; lienzo.height = ALTO;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite dibujar la imagen.');
  ctx.fillStyle = color.papel;
  ctx.fillRect(0, 0, ANCHO, ALTO);
  const fondo = await cargar(noche ? FONDOS_TARJETA.noche : FONDOS_TARJETA.dia).catch(() => null);
  if (fondo) ctx.drawImage(fondo, 0, 0, ANCHO, ALTO);
  return { lienzo, ctx, titulos: familia('--display', 'Georgia, serif'), cuerpo: familia('--body', 'system-ui, sans-serif'), noche, color };
}

/** El marco cuadrado donde la escena se funde con el papel; `cubre` recorta la imagen (una foto) en vez de contenerla. */
export function dibujarMarco({ ctx, color }: Lienzo, imagen: HTMLImageElement | null, cubre: boolean) {
  const { y, lado } = MARCO;
  ctx.save();
  ctx.shadowColor = 'rgba(30, 22, 8, .22)'; ctx.shadowBlur = 36; ctx.shadowOffsetY = 14;
  ctx.beginPath(); ctx.roundRect(X0, y, lado, lado, lado * .28);
  ctx.fillStyle = color.marco; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(X0 + 10, y + 10, lado - 20, lado - 20, (lado - 20) * .26);
  ctx.fillStyle = color.fondoMarco; ctx.fill();
  ctx.clip();
  if (imagen) {
    const dentro = lado - 20;
    const escala = (cubre ? Math.max : Math.min)(dentro / imagen.naturalWidth, dentro / imagen.naturalHeight);
    const [w, h] = [imagen.naturalWidth * escala, imagen.naturalHeight * escala];
    ctx.drawImage(imagen, X0 + 10 + (dentro - w) / 2, y + 10 + (dentro - h) / 2, w, h);
  }
  ctx.restore();
}

/** Bajo el marco: un título grande y, debajo, sus líneas de apoyo. Devuelve dónde termina. */
export function dibujarTitulo({ ctx, color, titulos, cuerpo }: Lienzo, titulo: string, apoyo: string[], destacado?: string): number {
  let y = MARCO.y + MARCO.lado + 104;
  ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color.tinta;
  ctx.font = `700 88px ${titulos}`;
  for (const l of lineas(ctx, titulo, UTIL)) { ctx.fillText(l, X0, y); y += 94; }
  y -= 30;
  ctx.fillStyle = color.apagado; ctx.font = `400 35px ${cuerpo}`;
  for (const texto of apoyo.filter(Boolean)) for (const l of lineas(ctx, texto, UTIL)) { ctx.fillText(l, X0, y); y += 48; }
  if (destacado) { y += 18; ctx.fillStyle = color.tinta; ctx.font = `650 38px ${cuerpo}`; ctx.fillText(destacado, X0, y); y += 30; }
  return y;
}

export type Pieza = { emblema?: string; fuerte: string; suave: string; suaveArriba?: boolean };

/** Las piezas del mismo tamaño que llenan el espacio hasta el pie, en `columnas` columnas: las medallas de la tarjeta
 * (con el emblema de su programa) y los datos del certificado. El bloque se centra en lo que queda: nunca deja un
 * hueco grande debajo. */
export async function dibujarPiezas({ ctx, color, cuerpo }: Lienzo, piezas: Pieza[], desde: number, columnas: number) {
  if (!piezas.length) return;
  const hueco = 20;
  const anchoPieza = (UTIL - hueco * (columnas - 1)) / columnas;
  const filas = Math.ceil(piezas.length / columnas);
  const pie = ALTO - 118;
  const libre = pie - (desde + 44);
  const altoPieza = Math.min(216, (libre - hueco * (filas - 1)) / filas);
  const emblemas = await Promise.all(piezas.map(p => p.emblema ? cargar(p.emblema).catch(() => null) : Promise.resolve(null)));
  const y = desde + 44 + Math.max(0, (libre - (altoPieza * filas + hueco * (filas - 1))) / 2);
  piezas.forEach((pieza, i) => {
    const px = X0 + (i % columnas) * (anchoPieza + hueco); const py = y + Math.floor(i / columnas) * (altoPieza + hueco);
    ctx.beginPath(); ctx.roundRect(px, py, anchoPieza, altoPieza, 26);
    ctx.fillStyle = color.pieza; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = color.borde; ctx.stroke();
    const lado = altoPieza - 20; const emblema = emblemas[i];
    if (emblema) ctx.drawImage(emblema, px + 10, py + 10, lado, lado);
    const tx = pieza.emblema ? px + 10 + lado + 8 : px + 28;
    if (pieza.suaveArriba) {
      ctx.fillStyle = color.apagado; ctx.font = `400 29px ${cuerpo}`; ctx.fillText(pieza.suave, tx, py + altoPieza / 2 - 10);
      ctx.fillStyle = color.tinta; ctx.font = `700 40px ${cuerpo}`; ctx.fillText(pieza.fuerte, tx, py + altoPieza / 2 + 36);
    } else {
      ctx.fillStyle = color.tinta; ctx.font = `700 40px ${cuerpo}`; ctx.fillText(pieza.fuerte, tx, py + altoPieza / 2 - 4);
      ctx.fillStyle = color.apagado; ctx.font = `400 29px ${cuerpo}`; ctx.fillText(pieza.suave, tx, py + altoPieza / 2 + 38);
    }
  });
}

/** El pie y la imagen terminada. */
export function terminar({ lienzo, ctx, color, cuerpo }: Lienzo, marca = 'Vespi Minería'): Promise<Blob> {
  ctx.fillStyle = color.apagado; ctx.font = `600 27px ${cuerpo}`;
  // The brand at the foot, in the language of the image: «Vespi Mining» in English.
  ctx.fillText(marca, X0, ALTO - 58);
  return new Promise<Blob>((listo, falla) => lienzo.toBlob(blob => blob ? listo(blob) : falla(new Error('No se pudo crear la imagen.')), 'image/png'));
}

export const emblemaDe = (programa: string) => EMBLEMAS[programa];
