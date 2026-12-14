'use client';

// Revisión de calidad: «Lo que firmas será revisado», y ocurre. Toda
// certificación validada espera aquí hasta que la jefatura del área registra «Revisada» o «Anulada», con su motivo.
// Anular no borra nada: las tres firmas siguen a la vista y el historial suma quién anuló. En la empresa real revisa
// quien ella designe; en la maqueta lo hace la jefatura, que también puso la tercera firma, y la hoja lo dice.
import { useEffect, useRef, useState } from 'react';
import { estadoCalidad, porRevisar } from '@/lib/lab/v2/calidad';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { certificacionesDe } from '@/lib/lab/v2/senales';
import { siguienteRol, type Recibo } from '@/lib/lab/three-step';
import FilaEstado from '../FilaEstado';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import RegistroFirmas from '../RegistroFirmas';
import { dia, nombre } from '../formato';
import { useMaqueta } from '../useMaqueta';

/** Bandeja de la jefatura. `instructorId` la acota a las certificaciones de un instructor (desde una señal). */
export function BandejaCalidad({ instructorId }: { instructorId?: string }) {
  const { estado, personaId, abrir } = useMaqueta();
  const todas = porRevisar(personaId, estado);
  const lista = instructorId ? todas.filter(r => r.pasos[1].personaId === instructorId) : todas;
  // Al llegar desde una señal, el foco va a esta bandeja: es lo que la señal nombró.
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (instructorId) titulo.current?.focus({ preventScroll: false }); }, [instructorId]);
  return <section className="v-bloque" aria-labelledby="m2-calidad-titulo">
    <h2 id="m2-calidad-titulo" ref={titulo} tabIndex={-1}>Revisión de calidad</h2>
    {instructorId && <p className="m2-nota">Certificaciones de {nombre(instructorId)}. <button type="button" className="m2-texto" onClick={() => abrir(null)}>Ver todas</button></p>}
    {lista.length ? <ul className="v-filas">{lista.map(r => <li className="v-fila" key={r.id}>
      <FilaEstado marca="neutra" texto={nombre(r.alumnoId)} nota={`${r.programa} · ${r.equipo} · certificó ${nombre(r.pasos[1].personaId)}`}
        alTocar={() => abrir('revisar:' + r.id)} />
    </li>)}</ul> : <p className="v-vacio">No hay certificados por revisar.</p>}
  </section>;
}

/** Las certificaciones de un instructor que una señal contó (recientes o todas), cada una con su estado y su lugar. */
export function BandejaInstructor({ instructorId, cuales }: { instructorId: string; cuales: 'recientes' | 'todas' }) {
  const { estado, personaId, abrir } = useMaqueta();
  const lista = certificacionesDe(instructorId, cuales, estado, FECHA_MAQUETA, { rol: 'jefatura', personaId });
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus({ preventScroll: false }); }, [instructorId, cuales]);
  const lugar = (r: Recibo) => siguienteRol(r) === 'jefatura' ? { texto: 'Por validar', destino: 'validar:' + r.id }
    : estadoCalidad(r.id, estado) === 'en-revision' ? { texto: 'En revisión de calidad', destino: 'revisar:' + r.id }
    : { texto: estadoCalidad(r.id, estado) === 'anulada' ? 'Anulada' : 'Revisada', destino: 'certificado:' + r.id };
  // Un instructor de otra área, o uno sin certificaciones que mostrar, no abre bandeja: no hay nada suyo que esta jefatura vea.
  if (!lista.length) return null;
  return <section className="v-bloque" aria-labelledby="m2-bandeja-instructor" data-bandeja-instructor>
    <h2 id="m2-bandeja-instructor" ref={titulo} tabIndex={-1}>Certificaciones de {nombre(instructorId)}</h2>
    <p className="m2-nota">{cuales === 'recientes' ? 'Las de los últimos siete días.' : 'Todas las que ha certificado.'} <button type="button" className="m2-texto" onClick={() => abrir(null)}>Ver la bandeja completa</button></p>
    <ul className="v-filas">{lista.map(r => <li className="v-fila" key={r.id}>
      <FilaEstado marca="neutra" estado={lugar(r).texto} texto={nombre(r.alumnoId)}
        nota={<>{r.programa} · {r.equipo} · certificado el <span className="m2-junto">{dia(r.pasos[1].fecha ?? '')}</span></>} alTocar={() => abrir(lugar(r).destino)} />
    </li>)}</ul>
  </section>;
}

export function HojaRevision({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { estado, personaId, despachar, aMano } = useMaqueta();
  const [anulando, setAnulando] = useState(false);
  const recibo = estado.recibos.find(r => r.id === id);
  if (!recibo) return null;
  const enRevision = estadoCalidad(id, estado) === 'en-revision';
  return <Hoja titulo={anulando ? 'Anular certificación' : 'Revisar certificado'} ancho="amplio" animar={aMano} onCerrar={onCerrar}>
    {!anulando && <>
      <p>Revisa quién firmó cada paso y registra el resultado.</p>
      <ul className="m2-firmas-revision" aria-label="Firmas">{recibo.pasos.map((paso, i) => <li key={paso.rol}>
        <span>{['Solicitó', 'Certificó', 'Validó'][i]}</span><strong>{nombre(paso.personaId)}</strong><span className="m2-junto">{paso.fecha ? dia(paso.fecha) : ''}</span>
      </li>)}</ul>
      {recibo.pasos[2].personaId === personaId && <p className="m2-nota">Tú validaste este certificado.</p>}
      <RegistroFirmas recibo={recibo} accion={enRevision && <div className="m2-acciones">
        <button type="button" className="mobile-action" onClick={() => { if (despachar({ tipo: 'revisarCalidad', reciboId: id, resultado: 'revisada' })) onCerrar(); }}>Registrar como revisada</button>
        <button type="button" className="mobile-text-action" onClick={() => setAnulando(true)}>Anular</button>
      </div>} />
    </>}
    {anulando && <>
      <p>La autorización deja de estar vigente. Las tres firmas y esta anulación quedan en el historial.</p>
      <Formulario accion="Anular certificación" campos={[{ id: 'motivo', etiqueta: 'Motivo', multilinea: true, obligatorio: true, maximo: 400, validar: valor => valor.trim() ? undefined : 'Escribe el motivo.' }]}
        onGuardar={({ motivo }) => { if (despachar({ tipo: 'revisarCalidad', reciboId: id, resultado: 'anulada', motivo })) onCerrar(); }} />
      <button type="button" className="m2-texto" onClick={() => setAnulando(false)}>Volver a la revisión</button>
    </>}
  </Hoja>;
}
