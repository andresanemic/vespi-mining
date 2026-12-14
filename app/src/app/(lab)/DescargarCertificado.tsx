'use client';

// PDF del certificado generado en el navegador desde el estado de la maqueta, también para los
// validados durante el recorrido. pdf-lib se carga solo al tocar el botón.
// Descarga: portado de src/app/app/encuesta/SurveyParticipant.tsx:117-127 (enlace temporal y
// setTimeout(() => URL.revokeObjectURL(url), 1000)).
import { useMaqueta } from './useMaqueta';
import { DownloadSimple } from '@phosphor-icons/react';
import { useState } from 'react';
import { historial, type Recibo } from '@/lib/lab/three-step';
import { conHora, FIRMA_DE, nombre, ROL_CARGO } from './formato';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';


// The PDF speaks the language of the screen. The Spanish is the text the document always had.
const es = {
  titulo: (n: string) => 'Certificado VM-' + n, encabezado: 'Certificado de instrucción',
  linea: (quien: string, equipo: string, programa: string) => `${quien} · ${equipo} · Programa ${programa}`, firmas: 'Firmas',
  devuelta: (cuando: string, comentario: string) => ` (devuelta por la jefatura el ${cuando}: «${comentario}»)`, identificador: (n: string) => 'Identificador: VM-' + n,
  queNo: 'Qué no acredita este certificado', queNoTexto: 'Registra quién firmó qué y cuándo. Por sí solo no certifica la competencia de la persona.',
  marca: 'Vespi Minería', pagina: (n: string, i: number, total: number) => `VM-${n} · Página ${i} de ${total}`, ejemplo: 'Documento de ejemplo de Vespi Minería',
  archivo: (n: string) => `certificado-VM-${n}.pdf`, preparando: 'Preparando el PDF', descargar: 'Descargar certificado',
};
const en: typeof es = {
  titulo: (n: string) => 'Certificate VM-' + n, encabezado: 'Training certificate',
  linea: (quien: string, equipo: string, programa: string) => `${quien} · ${equipo} · ${programa} program`, firmas: 'Signatures',
  devuelta: (cuando: string, comentario: string) => ` (returned by the supervisor on ${cuando}: “${comentario}”)`, identificador: (n: string) => 'ID: VM-' + n,
  queNo: 'What this certificate does not attest', queNoTexto: 'It records who signed what and when. On its own it does not certify the person’s competence.',
  marca: 'Vespi Mining', pagina: (n: string, i: number, total: number) => `VM-${n} · Page ${i} of ${total}`, ejemplo: 'Sample document from Vespi Mining',
  archivo: (n: string) => `certificate-VM-${n}.pdf`, preparando: 'Preparing the PDF', descargar: 'Download certificate',
};
const COPY: Record<Lang, typeof es> = { es, en };

async function generar(recibo: Recibo, lang: Lang) {
  const t = COPY[lang];
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(t.titulo(recibo.numero));
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const tinta = rgb(.12, .11, .1);
  const gris = rgb(.42, .4, .37);
  const [ancho, alto] = [595.28, 841.89];
  const margen = 56;
  let pagina = pdf.addPage([ancho, alto]);
  let y = alto - 96;
  const lineas = (texto: string, fuente = normal, tamano = 10.5) => {
    const palabras = texto.split(' ');
    const salida: string[] = [];
    let actual = '';
    for (const palabra of palabras) {
      const prueba = actual ? actual + ' ' + palabra : palabra;
      if (fuente.widthOfTextAtSize(prueba, tamano) > ancho - margen * 2 && actual) { salida.push(actual); actual = palabra; }
      else actual = prueba;
    }
    if (actual) salida.push(actual);
    return salida;
  };
  const escribir = (texto: string, { fuente = normal, tamano = 10.5, color = tinta, antes = 0 } = {}) => {
    y -= antes;
    for (const linea of lineas(texto, fuente, tamano)) {
      if (y < 90) { pagina = pdf.addPage([ancho, alto]); y = alto - 96; }
      pagina.drawText(linea, { x: margen, y, size: tamano, font: fuente, color });
      y -= tamano * 1.45;
    }
  };
  escribir(t.encabezado, { fuente: negrita, tamano: 20 });
  escribir(t.linea(nombre(recibo.alumnoId), etiqueta('equipo', recibo.equipo, lang), recibo.programa), { tamano: 12, antes: 4 });
  escribir(etiqueta('tema', recibo.tema, lang), { color: gris });
  escribir(t.firmas, { fuente: negrita, tamano: 13, antes: 14 });
  for (const evento of historial(recibo)) {
    const devuelta = evento.devuelta ? t.devuelta(conHora(evento.devuelta.fecha, lang), evento.devuelta.comentario) : '';
    escribir(`${evento.paso}. ${FIRMA_DE[lang][evento.rol].hecha}: ${ROL_CARGO[lang][evento.rol]}, ${nombre(evento.personaId)}, ${conHora(evento.fecha, lang)}${devuelta}`, { antes: 2 });
  }
  escribir(t.identificador(recibo.numero), { antes: 10 });
  escribir(t.queNo, { fuente: negrita, tamano: 13, antes: 14 });
  escribir(t.queNoTexto);
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    p.drawText(t.marca, { x: margen, y: alto - 48, size: 9, font: negrita, color: gris });
    p.drawText(t.pagina(recibo.numero, i + 1, paginas.length), { x: margen, y: 52, size: 9, font: normal, color: gris });
    p.drawText(t.ejemplo, { x: margen, y: 40, size: 9, font: normal, color: gris });
  });
  return pdf.save();
}

export default function DescargarCertificado({ recibo, primaria = false }: { recibo: Recibo; primaria?: boolean }) {
  const [generando, setGenerando] = useState(false);
  const { despachar } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  return <button type="button" className={primaria ? 'mobile-action' : 'mobile-text-action m2-descargar'} disabled={generando} aria-busy={generando || undefined} onClick={async () => {
    setGenerando(true);
    try {
      const bytes = await generar(recibo, lang);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = t.archivo(recibo.numero);
      enlace.click();
      despachar({ tipo: 'registrarDescarga', reciboId: recibo.id });
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally { setGenerando(false); }
  }}>
    {primaria && <DownloadSimple size={20} aria-hidden="true" />}{generando ? t.preparando : t.descargar}
  </button>;
}
