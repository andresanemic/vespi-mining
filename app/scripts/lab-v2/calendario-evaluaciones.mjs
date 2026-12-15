// Genera el segundo documento de ejemplo de Vespi Minería V2: un calendario de evaluaciones del grupo 3.
// Es el caso «documento sin leer» de las señales. No trae contenido
// técnico ni datos de personas reales: fechas ficticias y los cuatro programas. Uso:
//   node scripts/lab-v2/calendario-evaluaciones.mjs
//   node scripts/lab-v2/calendario-evaluaciones.mjs --en   (the English twin, calendario-evaluaciones-v1-en.pdf)
import { writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const ingles = process.argv.includes('--en');
const T = ingles ? {
  archivo: 'calendario-evaluaciones-v1-en.pdf', titulo: 'Evaluation calendar for December, group 3', marca: 'Vespi Mining',
  encabezado: 'Evaluation calendar for December', linea: 'Haulage area · Group 3 · CAEX E series',
  nota1: 'Each evaluation has a theory stage and a practical stage. The date is the one of the practical stage.',
  nota2: 'If you cannot attend, tell your instructor in “Your instructor listens”.',
  columnas: ['Date', 'Program', 'Stage', 'Time'],
  filas: [
    ['9 December', 'Inicia', 'Practical', 'Shift A, 09:00'],
    ['11 December', 'Puedo', 'Practical', 'Shift A, 09:00'],
    ['15 December', 'Más', 'Theory', 'Shift B, 15:00'],
    ['17 December', 'Más', 'Practical', 'Shift B, 15:00'],
    ['22 December', 'Avanza', 'Theory', 'Shift A, 09:00'],
  ],
  llevar: 'What to bring', items: ['Your valid authorization, if the evaluation is a renewal.', 'The confirmed reading of your group’s documents.'],
  pie: 'Evaluation calendar · Page 1 of 1', ejemplo: 'Sample document from Vespi Mining',
} : {
  archivo: 'calendario-evaluaciones-v1.pdf', titulo: 'Calendario de evaluaciones de diciembre, grupo 3', marca: 'Vespi Minería',
  encabezado: 'Calendario de evaluaciones de diciembre', linea: 'Área Transporte · Grupo 3 · CAEX serie E',
  nota1: 'Cada evaluación tiene una etapa teórica y una práctica. La fecha es la de la etapa práctica.',
  nota2: 'Si no puedes asistir, avisa a tu instructora en «Tu instructor te escucha».',
  columnas: ['Fecha', 'Programa', 'Etapa', 'Bloque'],
  filas: [
    ['9 de diciembre', 'Inicia', 'Práctica', 'Turno A, 09:00'],
    ['11 de diciembre', 'Puedo', 'Práctica', 'Turno A, 09:00'],
    ['15 de diciembre', 'Más', 'Teórica', 'Turno B, 15:00'],
    ['17 de diciembre', 'Más', 'Práctica', 'Turno B, 15:00'],
    ['22 de diciembre', 'Avanza', 'Teórica', 'Turno A, 09:00'],
  ],
  llevar: 'Qué llevar', items: ['Tu autorización vigente, si la evaluación es una renovación.', 'La lectura confirmada de los documentos de tu grupo.'],
  pie: 'Calendario de evaluaciones · Página 1 de 1', ejemplo: 'Documento de ejemplo de Vespi Minería',
};

const salida = new URL('../../public/lab/material/' + T.archivo, import.meta.url);
const pdf = await PDFDocument.create();
pdf.setTitle(T.titulo);
pdf.setCreationDate(new Date('2026-11-24T15:00:00Z'));
pdf.setModificationDate(new Date('2026-11-24T15:00:00Z'));
const [normal, negrita] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
const pagina = pdf.addPage([595, 842]);
const tinta = rgb(.24, .2, .15), gris = rgb(.42, .38, .33), linea = rgb(.85, .82, .76);
const margen = 56;
let y = 842 - 96;
const escribir = (texto, { fuente = normal, tamano = 11, color = tinta, x = margen } = {}) => pagina.drawText(texto, { x, y, size: tamano, font: fuente, color });

pagina.drawText(T.marca, { x: margen, y: 842 - 48, size: 9, font: negrita, color: gris });
escribir(T.encabezado, { fuente: negrita, tamano: 20 });
y -= 24;
escribir(T.linea, { tamano: 12, color: gris });
y -= 36;
escribir(T.nota1, { color: gris });
y -= 16;
escribir(T.nota2, { color: gris });
y -= 40;

const columnas = [margen, margen + 130, margen + 250, margen + 370];
const fila = (celdas, fuente = normal, color = tinta) => { celdas.forEach((c, i) => escribir(c, { fuente, color, x: columnas[i] })); y -= 12; pagina.drawLine({ start: { x: margen, y }, end: { x: 595 - margen, y }, thickness: .6, color: linea }); y -= 20; };
fila(T.columnas, negrita, gris);
for (const celdas of T.filas) fila(celdas);

y -= 12;
escribir(T.llevar, { fuente: negrita, tamano: 13 });
y -= 22;
for (const linea2 of T.items) { escribir('·  ' + linea2); y -= 18; }

pagina.drawText(T.pie, { x: margen, y: 52, size: 9, font: normal, color: gris });
pagina.drawText(T.ejemplo, { x: margen, y: 40, size: 9, font: normal, color: gris });
await writeFile(salida, await pdf.save());
console.log('Escrito', salida.pathname);
