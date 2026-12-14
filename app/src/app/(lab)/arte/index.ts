// Arte de Vespi Minería V2. Cada imagen está registrada como aprobada por el dueño del producto en REGISTRO.json.
// Solo se convirtió de formato: no se recorta ni se recompone.
// Los doce stickers mineros de la abeja y las escenas de faena son arte aprobado de la marca.
import fondoDia from './fondos/faena-fondo-dia.webp';
import fondoNoche from './fondos/faena-fondo-noche.webp';
import fondoAlDia from './fondos/faena-fondo-al-dia.webp';
import fondoAlDiaNoche from './fondos/faena-fondo-al-dia-noche.webp';
import faenaDia from '../faena-v1.webp';
import faenaNoche from './faena-noche.webp';
import faenaAlDia from './faena-al-dia.webp';
import faenaAlDiaNoche from './faena-al-dia-noche.webp';
import operadora from './stickers/01-operadora.webp';
import instructora from './stickers/02-instructora.webp';
import jefatura from './stickers/03-jefatura.webp';
import saludo from './stickers/04-saludo.webp';
import guia from './stickers/05-guia.webp';
import lupa from './stickers/06-lupa.webp';
import firma from './stickers/07-firma.webp';
import revisado from './stickers/08-revisado.webp';
import etapa from './stickers/09-etapa.webp';
import alDia from './stickers/10-al-dia.webp';
import plazo from './stickers/11-plazo.webp';
import lectura from './stickers/12-lectura.webp';
import tarjetaDia from './tarjeta/tarjeta-fondo-dia.webp';
import tarjetaNoche from './tarjeta/tarjeta-fondo-noche.webp';
import emblemaInicia from './tarjeta/emblema-inicia.webp';
import emblemaPuedo from './tarjeta/emblema-puedo.webp';
import emblemaMas from './tarjeta/emblema-mas.webp';
import emblemaAvanza from './tarjeta/emblema-avanza.webp';


// La tarjeta de la persona: dos fondos y un emblema por programa.
// Los cuatro emblemas valen lo mismo: ninguno es más grande ni más adornado que otro.
export const FONDOS_TARJETA = { dia: tarjetaDia.src, noche: tarjetaNoche.src } as const;
export const EMBLEMAS: Record<string, string> = { Inicia: emblemaInicia.src, Puedo: emblemaPuedo.src, 'Más': emblemaMas.src, Avanza: emblemaAvanza.src };

/** Los fondos detrás de la ventana: la misma faena, con la protagonista en el tercio derecho, que la
 * ventana deja a la vista. Las escenas de arriba siguen siendo la franja de arte dentro del Inicio en el teléfono. */
export const FONDOS = { dia: fondoDia.src, noche: fondoNoche.src, alDia: fondoAlDia.src, alDiaNoche: fondoAlDiaNoche.src } as const;
export const ESCENAS = { dia: faenaDia.src, noche: faenaNoche.src, alDia: faenaAlDia.src, alDiaNoche: faenaAlDiaNoche.src } as const;
export const ABEJAS = {
  operadora: operadora.src, instructora: instructora.src, jefatura: jefatura.src, saludo: saludo.src, guia: guia.src, lupa: lupa.src,
  firma: firma.src, revisado: revisado.src, etapa: etapa.src, alDia: alDia.src, plazo: plazo.src, lectura: lectura.src,
} as const;
export type AbejaMinera = keyof typeof ABEJAS;
