// npm run build && node tests/lab-minera-v2-material.mjs --built
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { inflateRawSync } from 'node:zlib';
import next from 'next';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib';

assert.ok(process.argv.includes('--built'), 'Ejecuta npm run build y vuelve a probar con --built.');
const base = '/lab/material/freno-servicio-v1';
const titulo = 'Uso del freno de servicio ante sobrevelocidad en camiones de extracción (CAEX)';
const marca = 'Documento de ejemplo de Vespi Minería · sin validez operacional';

// Lee una entrada de un ZIP sin dependencias (método 0 o 8).
function entradaZip(buffer, nombre) {
  let fin = buffer.length - 22;
  while (fin >= 0 && buffer.readUInt32LE(fin) !== 0x06054b50) fin--;
  assert.ok(fin >= 0, 'El DOCX no es un ZIP válido.');
  let cursor = buffer.readUInt32LE(fin + 16);
  const total = buffer.readUInt16LE(fin + 10);
  for (let i = 0; i < total; i++) {
    const metodo = buffer.readUInt16LE(cursor + 10);
    const comprimido = buffer.readUInt32LE(cursor + 20);
    const largoNombre = buffer.readUInt16LE(cursor + 28);
    const extra = buffer.readUInt16LE(cursor + 30);
    const comentario = buffer.readUInt16LE(cursor + 32);
    const local = buffer.readUInt32LE(cursor + 42);
    const actual = buffer.toString('utf8', cursor + 46, cursor + 46 + largoNombre);
    if (actual === nombre) {
      const inicio = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const datos = buffer.subarray(inicio, inicio + comprimido);
      return (metodo === 8 ? inflateRawSync(datos) : datos).toString('utf8');
    }
    cursor += 46 + largoNombre + extra + comentario;
  }
  return null;
}

// Texto de una página: descomprime sus contenidos y decodifica las cadenas hex de los operadores de texto
// (fuentes estándar de pdf-lib, codificación WinAnsi; basta latin1 para las comprobaciones).
function textoDePagina(pagina) {
  const contenidos = pagina.node.Contents();
  const flujos = contenidos instanceof PDFArray
    ? contenidos.asArray().map(ref => pagina.doc.context.lookup(ref))
    : [contenidos];
  let texto = '';
  for (const flujo of flujos) {
    const bytes = flujo instanceof PDFRawStream ? decodePDFRawStream(flujo).decode() : flujo.getContents();
    const operadores = Buffer.from(bytes).toString('latin1');
    for (const [, hex] of operadores.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) texto += Buffer.from(hex, 'hex').toString('latin1');
  }
  return texto;
}

function textoXml(xml) {
  return xml.replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
}

const app = next({ dev: false });
const servidor = createServer(app.getRequestHandler());
try {
  await app.prepare();
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const origen = 'http://127.0.0.1:' + servidor.address().port;
  const respuestas = {};
  for (const extension of ['pdf', 'docx', 'html']) {
    const respuesta = await fetch(origen + base + '.' + extension);
    assert.equal(respuesta.status, 200, extension + ' responde 200');
    assert.match(respuesta.headers.get('x-robots-tag') ?? '', /noindex/, extension + ' trae X-Robots-Tag: noindex');
    respuestas[extension] = Buffer.from(await respuesta.arrayBuffer());
  }

  const pdf = respuestas.pdf;
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  const documento = await PDFDocument.load(pdf);
  const paginas = documento.getPageCount();
  assert.ok(paginas >= 1 && paginas <= 3, 'El PDF tiene entre una y tres páginas: ' + paginas);
  let todo = '';
  for (const pagina of documento.getPages()) {
    const texto = textoDePagina(pagina);
    const marcas = texto.match(/Documento de ejemplo/g) ?? [];
    assert.ok(marcas.length >= 2, 'Encabezado y pie en cada página del PDF');
    todo += texto;
  }
  assert.ok(todo.includes('PRO-EJ-014'), 'El PDF contiene el código');
  assert.ok(todo.includes('Uso del freno de servicio ante sobrevelocidad'), 'El PDF contiene el título');

  const documentoXml = entradaZip(respuestas.docx, 'word/document.xml');
  assert.ok(documentoXml, 'El DOCX tiene word/document.xml');
  const cuerpo = textoXml(documentoXml);
  assert.ok(cuerpo.includes('PRO-EJ-014'));
  assert.ok(cuerpo.includes(titulo));
  const encabezado = textoXml(entradaZip(respuestas.docx, 'word/header1.xml') ?? '');
  const pie = textoXml(entradaZip(respuestas.docx, 'word/footer1.xml') ?? '');
  assert.ok(encabezado.includes(marca), 'Encabezado del DOCX');
  assert.ok(pie.includes(marca), 'Pie del DOCX');

  const html = respuestas.html.toString('utf8');
  assert.ok(html.includes('Documento de ejemplo'));
  assert.ok(html.includes('PRO-EJ-014'));
  assert.ok(html.includes(titulo));
  assert.match(html, /<meta name="robots" content="noindex/);
  console.log('PDF (' + paginas + ' páginas), DOCX y HTML de ejemplo con código, título, marca y noindex');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  servidor.closeAllConnections();
  if (servidor.listening) await new Promise(resolve => servidor.close(resolve));
  await app.close();
}
