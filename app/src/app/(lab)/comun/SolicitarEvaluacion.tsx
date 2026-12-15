'use client';

// Pedido de evaluación: el operador elige programa, equipo y tema, revisa lo que firma y firma la primera
// de las tres firmas. Con un pedido abierto para el mismo programa y equipo, lleva a ese pedido.
// «Renovar» llega con el pedido ya armado (programa y equipo de la autorización anterior).
import { useState } from 'react';
import { buscarCertificado, pedidoAbierto } from '@/lib/lab/v2/estado';
import { equipoPorArea, programasV2 } from '@/lib/lab/v2/datos';
import type { Programa } from '@/lib/lab/v2/tipos';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import RevisarFirma from '../RevisarFirma';
import { nombre, persona as buscarPersona } from '../formato';
import { useMaqueta } from '../useMaqueta';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';

type Pedido = { programa: Programa; equipo: string; tema: string };

const es = {
  yaTienes: 'Ya tienes un pedido abierto', hay: (programa: string, equipo: string) => <>Hay una solicitud abierta para {programa} en {equipo}. No se crea otra.</>,
  verAbierto: 'Ver el pedido abierto', renovar: 'Renovar autorización', solicitar: 'Solicitar evaluación',
  frase: (programa: string, equipo: string) => `Solicito la evaluación ${programa} en ${equipo}.`,
  operador: 'Operador', programa: 'Programa', equipo: 'Equipo', tema: 'Tema', recibe: 'Recibe', instructor: ' · Instructor', renueva: 'Renueva la autorización',
  sobre: 'Es la primera de tres firmas. Después, tu instructor acepta la solicitud y te evalúa en las etapas teórica y práctica; al final la jefatura valida.',
  quienVe: 'Ven esta firma tú, tu instructor y la jefatura de tu área.', boton: 'Firmar y enviar',
  recibira: (quien: string) => <>Tu instructor, {quien}, recibirá la solicitud.</>, revisar: 'Revisar antes de firmar',
  temaInicial: (area: string) => 'Evaluación de operación en ' + area.toLowerCase(),
};
const en: typeof es = {
  yaTienes: 'You already have an open request', hay: (programa: string, equipo: string) => <>There is an open request for {programa} on {equipo}. No new one is created.</>,
  verAbierto: 'See the open request', renovar: 'Renew authorization', solicitar: 'Request evaluation',
  frase: (programa: string, equipo: string) => `I request the ${programa} evaluation on ${equipo}.`,
  operador: 'Operator', programa: 'Program', equipo: 'Equipment', tema: 'Topic', recibe: 'Received by', instructor: ' · Instructor', renueva: 'Renews the authorization',
  sobre: 'It is the first of three signatures. Then your instructor accepts the request and evaluates you in the theory and practical stages; last, the supervisor validates.',
  quienVe: 'You, your instructor and your area’s supervisor see this signature.', boton: 'Sign and send',
  recibira: (quien: string) => <>Your instructor, {quien}, will receive the request.</>, revisar: 'Review before signing',
  temaInicial: (area: string) => 'Evaluación de operación en ' + area.toLowerCase(),
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function SolicitarEvaluacion({ renovar, onCerrar }: { renovar?: string; onCerrar: () => void }) {
  const { estado, personaId, despachar, abrir, aMano } = useMaqueta();
  const anterior = renovar ? buscarCertificado(estado, renovar) : null;
  const persona = buscarPersona(personaId);
  const equipo = equipoPorArea[persona?.area ?? 'Transporte'];
  const asignado = estado.asignados[personaId]?.programa ?? 'Inicia';
  const [pedido, setPedido] = useState<Pedido | null>(anterior ? { programa: anterior.programa, equipo: anterior.equipo, tema: anterior.tema } : null);
  // El pedido abierto se mira al armar el pedido, no después de firmar: el recién creado no es un duplicado.
  const [duplicado, setDuplicado] = useState<string | null>(null);
  const instructor = 'instructor';
  const lang = useLang();
  const t = COPY[lang];
  // The equipment and the topic are data: they stay in Spanish inside. In English the form shows their label, and
  // an untouched label goes back to the Spanish value; whatever the person types is kept as typed.
  const temaEs = t.temaInicial(persona?.area ?? 'faena');
  const eq = (valor: string) => etiqueta('equipo', valor, lang);
  const te = (valor: string) => etiqueta('tema', valor, lang);

  if (pedido) {
    if (duplicado) return <Hoja titulo={t.yaTienes} animar onCerrar={onCerrar}>
      <p>{t.hay(pedido.programa, eq(pedido.equipo))}</p>
      <button type="button" className="mobile-action" onClick={() => abrir('certificado:' + duplicado)}>{t.verAbierto}</button>
    </Hoja>;
    return <RevisarFirma titulo={anterior ? t.renovar : t.solicitar}
      frase={t.frase(pedido.programa, eq(pedido.equipo))}
      datos={[
        { etiqueta: t.operador, valor: nombre(personaId) },
        { etiqueta: t.programa, valor: pedido.programa },
        { etiqueta: t.equipo, valor: eq(pedido.equipo) },
        { etiqueta: t.tema, valor: te(pedido.tema) },
        { etiqueta: t.recibe, valor: nombre(instructor) + t.instructor },
        ...(anterior ? [{ etiqueta: t.renueva, valor: 'VM-' + anterior.numero }] : []),
      ]}
      sobre={t.sobre}
      quienVe={t.quienVe}
      boton={t.boton}
      onConfirmar={() => {
        const ok = despachar(anterior ? { tipo: 'renovar', reciboId: anterior.id } : { tipo: 'pedir', ...pedido });
        return ok;
      }}
      anclaje={{ rol: 'operador', paso: 'request', accion: anterior ? { tipo: 'renovar', reciboId: anterior.id } : { tipo: 'pedir', ...pedido } }}
      onCerrar={() => {
        const nuevo = pedidoAbierto(estado, personaId, pedido.programa, pedido.equipo);
        if (nuevo) abrir('certificado:' + nuevo.recibo.id); else onCerrar();
      }} />;
  }

  return <Hoja titulo={t.solicitar} animar={aMano} onCerrar={onCerrar}>
    <p>{t.recibira(nombre(instructor))}</p>
    <Formulario accion={t.revisar} campos={[
      { id: 'programa', etiqueta: t.programa, opciones: programasV2, valor: asignado, obligatorio: true },
      { id: 'equipo', etiqueta: t.equipo, valor: eq(equipo), obligatorio: true, maximo: 60 },
      { id: 'tema', etiqueta: t.tema, valor: te(temaEs), obligatorio: true, maximo: 120 },
    ]} onGuardar={datos => {
      const nuevo = { programa: datos.programa as Programa, equipo: datos.equipo === eq(equipo) ? equipo : datos.equipo, tema: datos.tema === te(temaEs) ? temaEs : datos.tema };
      setDuplicado(pedidoAbierto(estado, personaId, nuevo.programa, nuevo.equipo)?.recibo.id ?? null);
      setPedido(nuevo);
    }} />
  </Hoja>;
}
