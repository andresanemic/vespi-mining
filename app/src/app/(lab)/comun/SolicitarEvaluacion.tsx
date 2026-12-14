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

type Pedido = { programa: Programa; equipo: string; tema: string };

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

  if (pedido) {
    if (duplicado) return <Hoja titulo="Ya tienes un pedido abierto" animar onCerrar={onCerrar}>
      <p>Hay una solicitud abierta para {pedido.programa} en {pedido.equipo}. No se crea otra.</p>
      <button type="button" className="mobile-action" onClick={() => abrir('certificado:' + duplicado)}>Ver el pedido abierto</button>
    </Hoja>;
    return <RevisarFirma titulo={anterior ? 'Renovar autorización' : 'Solicitar evaluación'}
      frase={`Solicito la evaluación ${pedido.programa} en ${pedido.equipo}.`}
      datos={[
        { etiqueta: 'Operador', valor: nombre(personaId) },
        { etiqueta: 'Programa', valor: pedido.programa },
        { etiqueta: 'Equipo', valor: pedido.equipo },
        { etiqueta: 'Tema', valor: pedido.tema },
        { etiqueta: 'Recibe', valor: nombre(instructor) + ' · Instructor' },
        ...(anterior ? [{ etiqueta: 'Renueva la autorización', valor: 'VM-' + anterior.numero }] : []),
      ]}
      sobre="Es la primera de tres firmas. Después, tu instructor acepta la solicitud y te evalúa en las etapas teórica y práctica; al final la jefatura valida."
      quienVe="Ven esta firma tú, tu instructor y la jefatura de tu área."
      boton="Firmar y enviar"
      onConfirmar={() => {
        const ok = despachar(anterior ? { tipo: 'renovar', reciboId: anterior.id } : { tipo: 'pedir', ...pedido });
        return ok;
      }}
      onCerrar={() => {
        const nuevo = pedidoAbierto(estado, personaId, pedido.programa, pedido.equipo);
        if (nuevo) abrir('certificado:' + nuevo.recibo.id); else onCerrar();
      }} />;
  }

  return <Hoja titulo="Solicitar evaluación" animar={aMano} onCerrar={onCerrar}>
    <p>Tu instructor, {nombre(instructor)}, recibirá la solicitud.</p>
    <Formulario accion="Revisar antes de firmar" campos={[
      { id: 'programa', etiqueta: 'Programa', opciones: programasV2, valor: asignado, obligatorio: true },
      { id: 'equipo', etiqueta: 'Equipo', valor: equipo, obligatorio: true, maximo: 60 },
      { id: 'tema', etiqueta: 'Tema', valor: 'Evaluación de operación en ' + (persona?.area ?? 'faena').toLowerCase(), obligatorio: true, maximo: 120 },
    ]} onGuardar={datos => {
      const nuevo = { programa: datos.programa as Programa, equipo: datos.equipo, tema: datos.tema };
      setDuplicado(pedidoAbierto(estado, personaId, nuevo.programa, nuevo.equipo)?.recibo.id ?? null);
      setPedido(nuevo);
    }} />
  </Hoja>;
}
