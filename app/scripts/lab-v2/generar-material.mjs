// node scripts/lab-v2/generar-material.mjs <ruta del procedimiento aprobado .md>
// node scripts/lab-v2/generar-material.mjs --en scripts/lab-v2/freno-servicio-en.md
// Genera el procedimiento de ejemplo de Vespi Minería en PDF, Word y vista previa HTML.
// With --en it writes only the English PDF (freno-servicio-v1-en.pdf) from the English text; the Spanish files stay.
// El texto del procedimiento se copia tal cual desde el título, sin la nota inicial.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  AlignmentType, Document, Footer, Header, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun,
} from 'docx';

const ingles = process.argv.includes('--en');
const fuente = process.argv.slice(2).find(a => a !== '--en');
if (!fuente) { console.error('Uso: node scripts/lab-v2/generar-material.mjs <procedimiento.md>'); console.error('English: node scripts/lab-v2/generar-material.mjs --en scripts/lab-v2/freno-servicio-en.md'); process.exit(1); }
const destino = new URL('../../public/lab/material/', import.meta.url);
const MARCA = ingles ? 'Sample document from Vespi Mining · not valid for operations' : 'Documento de ejemplo de Vespi Minería · sin validez operacional';
const CREADOR = ingles ? 'Vespi Mining · demo' : 'Vespi Minería · maqueta';
const pagina_ = (i, total) => ingles ? `Page ${i} of ${total}` : 'Página ' + i + ' de ' + total;

// ── Lectura del texto aprobado ──────────────────────────────────────────────
const md = (await readFile(fuente, 'utf8')).replace(/\r\n/g, '\n');
const cuerpo = md.slice(md.indexOf('\n---\n') + 5).trim();
const lineas = cuerpo.split('\n');
const titulo = lineas.shift().replace(/^\*\*|\*\*$/g, '').trim();
const bloques = [];
for (const linea of lineas) {
  if (!linea.trim()) continue;
  if (linea.startsWith('## ')) bloques.push({ tipo: 'seccion', texto: linea.slice(3).trim() });
  else if (/^\d+\. /.test(linea)) bloques.push({ tipo: 'numerado', numero: linea.match(/^(\d+)\./)[1], texto: linea.replace(/^\d+\. /, '') });
  else if (linea.startsWith('- ')) bloques.push({ tipo: 'vineta', texto: linea.slice(2) });
  else bloques.push({ tipo: 'parrafo', texto: linea.trim() });
}
const codigo = bloques.shift().texto; // «Código: PRO-EJ-014 · Versión 1 · Área Transporte»
if (!codigo.startsWith(ingles ? 'Code: PRO-EJ-014' : 'Código: PRO-EJ-014')) throw new Error('El texto aprobado cambió de forma: ' + codigo);

// «**negrita** resto» → tramos con su peso.
function tramos(texto) {
  return texto.split(/(\*\*[^*]+\*\*)/).filter(Boolean)
    .map(parte => parte.startsWith('**') ? { texto: parte.slice(2, -2), negrita: true } : { texto: parte, negrita: false });
}

// ── PDF (pdf-lib, A4, Helvetica: WinAnsi cubre tildes, ñ, «», ·) ────────────
async function pdf() {
  const doc = await PDFDocument.create();
  doc.setTitle(titulo);
  doc.setSubject(MARCA);
  doc.setCreator(CREADOR);
  doc.setProducer('pdf-lib');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrita = await doc.embedFont(StandardFonts.HelveticaBold);
  const [ancho, alto] = [595.28, 841.89];
  const margen = 64;
  const util = ancho - margen * 2;
  const tinta = rgb(0.13, 0.12, 0.1);
  const tenue = rgb(0.42, 0.4, 0.36);
  const paginas = [];
  let pagina;
  let y;

  function nuevaPagina() {
    pagina = doc.addPage([ancho, alto]);
    paginas.push(pagina);
    y = alto - margen - 22;
  }
  function espacio(necesario) { if (y - necesario < margen + 30) nuevaPagina(); }

  // Escribe tramos con ajuste de línea por palabra; sangria para listas.
  function escribir(partes, { tamano = 10.5, interlinea = 15, sangria = 0, prefijo = null, color = tinta } = {}) {
    const palabras = [];
    for (const parte of partes) for (const pedazo of parte.texto.split(/(\s+)/)) if (pedazo) palabras.push({ texto: pedazo, fuente: parte.negrita ? negrita : normal });
    const lineasPdf = [[]];
    let ocupado = 0;
    const disponible = util - sangria;
    for (const palabra of palabras) {
      const medida = palabra.fuente.widthOfTextAtSize(palabra.texto, tamano);
      if (/^\s+$/.test(palabra.texto)) {
        if (ocupado === 0) continue;
        lineasPdf.at(-1).push(palabra); ocupado += medida; continue;
      }
      if (ocupado + medida > disponible && ocupado > 0) {
        while (/^\s+$/.test(lineasPdf.at(-1).at(-1)?.texto ?? 'x')) lineasPdf.at(-1).pop();
        lineasPdf.push([]); ocupado = 0;
      }
      lineasPdf.at(-1).push(palabra); ocupado += medida;
    }
    lineasPdf.forEach((linea, indice) => {
      espacio(interlinea);
      if (indice === 0 && prefijo) pagina.drawText(prefijo, { x: margen + sangria - 16, y, size: tamano, font: normal, color });
      let x = margen + sangria;
      for (const palabra of linea) {
        pagina.drawText(palabra.texto, { x, y, size: tamano, font: palabra.fuente, color });
        x += palabra.fuente.widthOfTextAtSize(palabra.texto, tamano);
      }
      y -= interlinea;
    });
  }

  nuevaPagina();
  escribir([{ texto: titulo, negrita: true }], { tamano: 16, interlinea: 21 });
  y -= 4;
  escribir([{ texto: codigo, negrita: false }], { tamano: 10, color: tenue });
  y -= 10;
  for (const bloque of bloques) {
    if (bloque.tipo === 'seccion') { y -= 8; espacio(40); escribir([{ texto: bloque.texto, negrita: true }], { tamano: 12, interlinea: 18 }); y -= 2; }
    else if (bloque.tipo === 'numerado') { escribir(tramos(bloque.texto), { sangria: 18, prefijo: bloque.numero + '.' }); y -= 3; }
    else if (bloque.tipo === 'vineta') { escribir(tramos(bloque.texto), { sangria: 18, prefijo: '•' }); y -= 3; }
    else { escribir(tramos(bloque.texto)); y -= 6; }
  }

  // Encabezado y pie en cada página, con la marca de documento de ejemplo.
  paginas.forEach((hoja, indice) => {
    const tamano = 8.5;
    hoja.drawText(MARCA, { x: margen, y: alto - margen + 18, size: tamano, font: normal, color: tenue });
    hoja.drawLine({ start: { x: margen, y: alto - margen + 12 }, end: { x: ancho - margen, y: alto - margen + 12 }, thickness: 0.5, color: tenue });
    hoja.drawLine({ start: { x: margen, y: margen - 4 }, end: { x: ancho - margen, y: margen - 4 }, thickness: 0.5, color: tenue });
    hoja.drawText(MARCA, { x: margen, y: margen - 18, size: tamano, font: normal, color: tenue });
    const numero = pagina_(indice + 1, paginas.length);
    hoja.drawText(numero, { x: ancho - margen - normal.widthOfTextAtSize(numero, tamano), y: margen - 18, size: tamano, font: normal, color: tenue });
  });
  return doc.save();
}

// ── Word (docx) ─────────────────────────────────────────────────────────────
async function docx() {
  const runs = (texto, extra = {}) => tramos(texto).map(t => new TextRun({ text: t.texto, bold: t.negrita, ...extra }));
  const marca = () => new Paragraph({ children: [new TextRun({ text: MARCA, size: 17, color: '6B665C' })] });
  const hijos = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: titulo, bold: true, size: 32 })] }),
    new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: codigo, color: '6B665C', size: 20 })] }),
  ];
  let lista = 0;
  let anterior = null;
  for (const bloque of bloques) {
    if (bloque.tipo === 'numerado' && anterior !== 'numerado') lista++;
    if (bloque.tipo === 'seccion') hijos.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 80 }, children: [new TextRun({ text: bloque.texto, bold: true, size: 24 })] }));
    else if (bloque.tipo === 'numerado') hijos.push(new Paragraph({ numbering: { reference: 'pasos', level: 0, instance: lista }, children: runs(bloque.texto) }));
    else if (bloque.tipo === 'vineta') hijos.push(new Paragraph({ bullet: { level: 0 }, children: runs(bloque.texto) }));
    else hijos.push(new Paragraph({ spacing: { after: 120 }, children: runs(bloque.texto) }));
    anterior = bloque.tipo;
  }
  const documento = new Document({
    title: titulo,
    subject: MARCA,
    creator: 'Vespi Minería · maqueta',
    styles: { default: { document: { run: { font: 'Arial', size: 21 } } } },
    numbering: { config: [{ reference: 'pasos', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START }] }] },
    sections: [{
      headers: { default: new Header({ children: [marca()] }) },
      footers: { default: new Footer({ children: [marca()] }) },
      children: hijos,
    }],
  });
  return Packer.toBuffer(documento);
}

// ── Vista previa HTML del Word ──────────────────────────────────────────────
function html() {
  const escapar = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const enLinea = texto => tramos(texto).map(t => t.negrita ? '<strong>' + escapar(t.texto) + '</strong>' : escapar(t.texto)).join('');
  let cuerpoHtml = '';
  let abierta = null;
  const cerrar = () => { if (abierta) { cuerpoHtml += '</' + abierta + '>\n'; abierta = null; } };
  for (const bloque of bloques) {
    const etiqueta = bloque.tipo === 'numerado' ? 'ol' : bloque.tipo === 'vineta' ? 'ul' : null;
    if (etiqueta !== abierta) { cerrar(); if (etiqueta) { cuerpoHtml += '<' + etiqueta + '>\n'; abierta = etiqueta; } }
    if (bloque.tipo === 'seccion') cuerpoHtml += '<h2>' + escapar(bloque.texto) + '</h2>\n';
    else if (etiqueta) cuerpoHtml += '<li>' + enLinea(bloque.texto) + '</li>\n';
    else cuerpoHtml += '<p>' + enLinea(bloque.texto) + '</p>\n';
  }
  cerrar();
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapar(titulo)}</title>
<style>
:root { color-scheme: light dark; --tinta: #221f1a; --tenue: #6b665c; --papel: #fbf8f1; --linea: #d9d2c3; }
@media (prefers-color-scheme: dark) { :root { --tinta: #ece6d8; --tenue: #a8a193; --papel: #1c1a16; --linea: #3a362e; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--papel); color: var(--tinta); font: 16px/1.6 "IBM Plex Sans", Arial, sans-serif; }
main { max-width: 42rem; margin: 0 auto; padding: 1.25rem 1.25rem 2rem; }
.marca { font-size: 0.8125rem; color: var(--tenue); border-bottom: 1px solid var(--linea); padding-bottom: 0.5rem; margin: 0 0 1.25rem; }
.marca.pie { border-bottom: 0; border-top: 1px solid var(--linea); padding: 0.5rem 0 0; margin: 2rem 0 0; }
h1 { font-family: Fraunces, Georgia, serif; font-size: 1.5rem; line-height: 1.25; margin: 0 0 0.25rem; }
.codigo { color: var(--tenue); margin: 0 0 1.5rem; }
h2 { font-size: 1.0625rem; margin: 1.75rem 0 0.5rem; }
ol, ul { padding-left: 1.5rem; }
li { margin: 0.25rem 0; }
</style>
</head>
<body>
<main>
<p class="marca">${escapar(MARCA)}</p>
<h1>${escapar(titulo)}</h1>
<p class="codigo">${escapar(codigo)}</p>
${cuerpoHtml}<p class="marca pie">${escapar(MARCA)}</p>
</main>
</body>
</html>
`;
}

await mkdir(destino, { recursive: true });
if (ingles) {
  await writeFile(new URL('freno-servicio-v1-en.pdf', destino), await pdf());
  console.log('Wrote the English PDF in ' + destino.pathname);
} else {
  await writeFile(new URL('freno-servicio-v1.pdf', destino), await pdf());
  await writeFile(new URL('freno-servicio-v1.docx', destino), await docx());
  await writeFile(new URL('freno-servicio-v1.html', destino), html());
  console.log('Generados PDF, Word y vista previa en ' + destino.pathname);
}
