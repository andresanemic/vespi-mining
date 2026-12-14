// Genera el segundo documento de ejemplo de Vespi Minería V2: un calendario de evaluaciones del grupo 3.
// Es el caso «documento sin leer» de las señales. No trae contenido
// técnico ni datos de personas reales: fechas ficticias y los cuatro programas. Uso:
//   node scripts/lab-v2/calendario-evaluaciones.mjs
import { writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const salida = new URL('../../public/lab/material/calendario-evaluaciones-v1.pdf', import.meta.url);
const pdf = await PDFDocument.create();
pdf.setTitle('Calendario de evaluaciones de diciembre, grupo 3');
pdf.setCreationDate(new Date('2026-11-24T15:00:00Z'));
pdf.setModificationDate(new Date('2026-11-24T15:00:00Z'));
const [normal, negrita] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
const pagina = pdf.addPage([595, 842]);
const tinta = rgb(.24, .2, .15), gris = rgb(.42, .38, .33), linea = rgb(.85, .82, .76);
const margen = 56;
let y = 842 - 96;
const escribir = (texto, { fuente = normal, tamano = 11, color = tinta, x = margen } = {}) => pagina.drawText(texto, { x, y, size: tamano, font: fuente, color });

pagina.drawText('Vespi Minería', { x: margen, y: 842 - 48, size: 9, font: negrita, color: gris });
escribir('Calendario de evaluaciones de diciembre', { fuente: negrita, tamano: 20 });
y -= 24;
escribir('Área Transporte · Grupo 3 · CAEX serie E', { tamano: 12, color: gris });
y -= 36;
escribir('Cada evaluación tiene una etapa teórica y una práctica. La fecha es la de la etapa práctica.', { color: gris });
y -= 16;
escribir('Si no puedes asistir, avisa a tu instructora en «Tu instructor te escucha».', { color: gris });
y -= 40;

const columnas = [margen, margen + 130, margen + 250, margen + 370];
const fila = (celdas, fuente = normal, color = tinta) => { celdas.forEach((c, i) => escribir(c, { fuente, color, x: columnas[i] })); y -= 12; pagina.drawLine({ start: { x: margen, y }, end: { x: 595 - margen, y }, thickness: .6, color: linea }); y -= 20; };
fila(['Fecha', 'Programa', 'Etapa', 'Bloque'], negrita, gris);
for (const celdas of [
  ['9 de diciembre', 'Inicia', 'Práctica', 'Turno A, 09:00'],
  ['11 de diciembre', 'Puedo', 'Práctica', 'Turno A, 09:00'],
  ['15 de diciembre', 'Más', 'Teórica', 'Turno B, 15:00'],
  ['17 de diciembre', 'Más', 'Práctica', 'Turno B, 15:00'],
  ['22 de diciembre', 'Avanza', 'Teórica', 'Turno A, 09:00'],
]) fila(celdas);

y -= 12;
escribir('Qué llevar', { fuente: negrita, tamano: 13 });
y -= 22;
for (const linea2 of ['Tu autorización vigente, si la evaluación es una renovación.', 'La lectura confirmada de los documentos de tu grupo.']) { escribir('·  ' + linea2); y -= 18; }

pagina.drawText('Calendario de evaluaciones · Página 1 de 1', { x: margen, y: 52, size: 9, font: normal, color: gris });
pagina.drawText('Documento de ejemplo de Vespi Minería', { x: margen, y: 40, size: 9, font: normal, color: gris });
await writeFile(salida, await pdf.save());
console.log('Escrito', salida.pathname);
