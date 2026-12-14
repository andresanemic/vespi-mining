'use client';

// PDF del certificado generado en el navegador desde el estado de la maqueta, también para los
// validados durante el recorrido. pdf-lib se carga solo al tocar el botón.
// Descarga: portado de src/app/app/encuesta/SurveyParticipant.tsx:117-127 (enlace temporal y
// setTimeout(() => URL.revokeObjectURL(url), 1000)).
import { useMaqueta } from './useMaqueta';
import { DownloadSimple } from '@phosphor-icons/react';
import { useState } from 'react';
import { historial, type Recibo } from '@/lib/lab/three-step';
import { conHora, firmaDe, nombre, rolCargo } from './formato';


async function generar(recibo: Recibo) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Certificado VM-' + recibo.numero);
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
  escribir('Certificado de instrucción', { fuente: negrita, tamano: 20 });
  escribir(`${nombre(recibo.alumnoId)} · ${recibo.equipo} · Programa ${recibo.programa}`, { tamano: 12, antes: 4 });
  escribir(recibo.tema, { color: gris });
  escribir('Firmas', { fuente: negrita, tamano: 13, antes: 14 });
  for (const evento of historial(recibo)) {
    const devuelta = evento.devuelta ? ` (devuelta por la jefatura el ${conHora(evento.devuelta.fecha)}: «${evento.devuelta.comentario}»)` : '';
    escribir(`${evento.paso}. ${firmaDe[evento.rol].hecha}: ${rolCargo[evento.rol]}, ${nombre(evento.personaId)}, ${conHora(evento.fecha)}${devuelta}`, { antes: 2 });
  }
  escribir('Identificador: VM-' + recibo.numero, { antes: 10 });
  escribir('Qué no acredita este certificado', { fuente: negrita, tamano: 13, antes: 14 });
  escribir('Registra quién firmó qué y cuándo. Por sí solo no certifica la competencia de la persona.');
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    p.drawText('Vespi Minería', { x: margen, y: alto - 48, size: 9, font: negrita, color: gris });
    p.drawText(`VM-${recibo.numero} · Página ${i + 1} de ${paginas.length}`, { x: margen, y: 52, size: 9, font: normal, color: gris });
    p.drawText('Documento de ejemplo de Vespi Minería', { x: margen, y: 40, size: 9, font: normal, color: gris });
  });
  return pdf.save();
}

export default function DescargarCertificado({ recibo, primaria = false }: { recibo: Recibo; primaria?: boolean }) {
  const [generando, setGenerando] = useState(false);
  const { despachar } = useMaqueta();
  return <button type="button" className={primaria ? 'mobile-action' : 'mobile-text-action m2-descargar'} disabled={generando} aria-busy={generando || undefined} onClick={async () => {
    setGenerando(true);
    try {
      const bytes = await generar(recibo);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `certificado-VM-${recibo.numero}.pdf`;
      enlace.click();
      despachar({ tipo: 'registrarDescarga', reciboId: recibo.id });
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally { setGenerando(false); }
  }}>
    {primaria && <DownloadSimple size={20} aria-hidden="true" />}{generando ? 'Preparando el PDF' : 'Descargar certificado'}
  </button>;
}
