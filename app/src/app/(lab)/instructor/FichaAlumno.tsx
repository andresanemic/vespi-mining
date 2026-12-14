'use client';

// Ficha del alumno: quién es (respetando su visibilidad), su solicitud abierta (aceptar o rechazar con
// motivo, cerrar con motivo), etapas teórica y práctica de cinco pasos, cierre de brechas, corrección tras
// una devolución y «Certificar» (si falta algo, el texto dice qué). Hándicap, habilidades y «Enviar carta».
// Etapas: base V1/EvaluacionEtapas.tsx:36-44 (un paso a la vez, con el paso actual nombrado).
import { lugarDe } from '@/lib/lab/v2/camino';
import Ayuda from '../comun/Ayuda';
import { useState } from 'react';
import { camposEtapa } from '@/lib/lab/colaboracion';
import { siguienteRol, type Recibo } from '@/lib/lab/three-step';
import { motivoNoPuedeCertificar } from '@/lib/lab/v2/estado';
import FichaPersona from '../FichaPersona';
import Formulario from '../Formulario';
import Hoja from '../Hoja';
import Reconocimientos from '../Reconocimientos';
import RegistroFirmas from '../RegistroFirmas';
import RevisarFirma from '../RevisarFirma';
import { AvanceEtapas } from '../operador/Instruccion';
import { conHora, fraseFirma, nombre, persona as buscarPersona, resultadoDe } from '../formato';
import { useMaqueta } from '../useMaqueta';

type Modo = 'ver' | 'rechazar' | 'cerrar' | 'correccion' | 'certificar' | 'carta';

function Evaluacion({ recibo, setModo }: { recibo: Recibo; setModo: (m: Modo) => void }) {
  const { estado, despachar } = useMaqueta();
  const solicitud = estado.solicitudes.find(s => s.recibo.id === recibo.id);
  const etapas = estado.etapas[recibo.id] ?? { teorica: 0, practica: 0 };
  const brecha = estado.brechas[recibo.id];
  const devoluciones = recibo.devoluciones ?? [];
  const correcciones = estado.correcciones[recibo.id] ?? [];
  const impedimento = motivoNoPuedeCertificar(estado, recibo);
  if (!solicitud?.decision) return <section className="m2-seccion" aria-label="Solicitud">
    <p><strong>Solicitud por aceptar.</strong> {nombre(recibo.alumnoId)} pidió la evaluación {recibo.programa} en {recibo.equipo}.</p>
    <div className="m2-acciones">
      <button type="button" className="mobile-action" onClick={() => despachar({ tipo: 'responderSolicitud', reciboId: recibo.id, decision: 'aceptada' })}>Aceptar solicitud</button>
      <button type="button" className="m2-secundario" onClick={() => setModo('rechazar')}>Rechazar con motivo</button>
    </div>
  </section>;
  const etapa = etapas.teorica < 5 ? 'teorica' : etapas.practica < 5 ? 'practica' : null;
  return <section className="m2-seccion" aria-label="Evaluación">
    <AvanceEtapas estado={estado} recibo={recibo} />
    {etapa && <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'completarPasoEtapa', reciboId: recibo.id, etapa, paso: etapas[etapa] + 1 })}>
      Completar: {camposEtapa[etapas[etapa]].toLowerCase()} ({etapa === 'teorica' ? 'teórica' : 'práctica'}, paso {etapas[etapa] + 1} de 5)
    </button>}
    {brecha && <p className={brecha.cerrada ? 'm2-nota' : ''}>Brecha<Ayuda clave="brecha" />: {brecha.texto} · {brecha.cerrada ? 'cerrada' : 'abierta'}
      {!brecha.cerrada && <> <button type="button" className="m2-texto" onClick={() => despachar({ tipo: 'cerrarBrecha', reciboId: recibo.id })}>Cerrar brecha</button></>}</p>}
    {devoluciones.length > correcciones.length && <div className="m2-devuelta">
      <p><strong>Devuelto por la jefatura</strong> el {conHora(devoluciones.at(-1)!.fecha)}: «{devoluciones.at(-1)!.comentario}»</p>
      <button type="button" className="m2-secundario" onClick={() => setModo('correccion')}>Registrar la corrección</button>
    </div>}
    {impedimento && <p className="m2-nota" id="m2-falta-certificar">Para certificar: {impedimento.charAt(0).toLowerCase() + impedimento.slice(1)}</p>}
    <div className="m2-acciones">
      <button type="button" className="mobile-action" disabled={Boolean(impedimento)} aria-describedby={impedimento ? 'm2-falta-certificar' : undefined}
        onClick={() => setModo('certificar')}>Certificar</button>
      <button type="button" className="m2-secundario" onClick={() => setModo('cerrar')}>Cerrar sin certificar</button>
    </div>
  </section>;
}

export default function FichaAlumno({ alumnoId, onCerrar }: { alumnoId: string; onCerrar: () => void }) {
  const { estado, despachar, aMano } = useMaqueta();
  const [modo, setModo] = useState<Modo>('ver');
  const persona = buscarPersona(alumnoId);
  const abiertos = estado.recibos.filter(r => r.alumnoId === alumnoId && siguienteRol(r) && siguienteRol(r) !== 'operador' &&
    !estado.cierres.some(c => c.reciboId === r.id) && estado.solicitudes.find(s => s.recibo.id === r.id)?.decision?.estado !== 'rechazada');
  const recibo = abiertos.find(r => siguienteRol(r) === 'instructor') ?? abiertos[0];
  if (!persona) return null;
  if (modo === 'certificar' && recibo) return <RevisarFirma titulo="Certificar" frase={fraseFirma(recibo, 'instructor')} boton="Firmar"
    datos={[
      { etiqueta: 'Operador', valor: persona.nombre },
      { etiqueta: 'Programa', valor: recibo.programa },
      { etiqueta: 'Equipo', valor: recibo.equipo },
      { etiqueta: 'Resultado', valor: resultadoDe(estado, recibo) },
      { etiqueta: 'Firma anterior', valor: 'Solicitud de ' + persona.nombre },
    ]}
    sobre="Es la segunda de tres firmas. Después la jefatura revisa las dos firmas y valida o devuelve el certificado con un comentario."
    quienVe="Ven esta firma la persona evaluada, tú y la jefatura del área."
    onConfirmar={() => despachar({ tipo: 'certificar', reciboId: recibo.id })} onCerrar={() => setModo('ver')} />;
  const titulo = { ver: persona.nombre, rechazar: 'Rechazar solicitud', cerrar: 'Cerrar sin certificar', correccion: 'Registrar la corrección', certificar: persona.nombre, carta: 'Enviar carta' }[modo];
  return <Hoja titulo={titulo} ancho="amplio" className="m2-ficha-alumno" animar={aMano} onCerrar={onCerrar}>
    {modo === 'ver' && <>
      {/* Los programas que la persona tiene certificados; el programa «asignado» de los datos no es un dato que tenga. */}
      <p className="m2-nota">{lugarDe(alumnoId, estado) === 'Aún sin programas' ? 'Aún sin programas' : 'Programas: ' + lugarDe(alumnoId, estado)}</p>
      {recibo ? <RegistroFirmas recibo={recibo}>{siguienteRol(recibo) === 'instructor' && <Evaluacion recibo={recibo} setModo={setModo} />}</RegistroFirmas>
        : <p className="v-vacio">Sin evaluaciones abiertas.</p>}
      <Reconocimientos personaId={alumnoId} />
      <button type="button" className="m2-texto" onClick={() => setModo('carta')}>Enviar carta de felicitación</button>
      <FichaPersona personaId={alumnoId} />
    </>}
    {modo === 'rechazar' && recibo && <Formulario accion="Rechazar solicitud" campos={[{ id: 'motivo', etiqueta: 'Motivo', multilinea: true, obligatorio: true, maximo: 280 }]}
      onGuardar={({ motivo }) => { if (despachar({ tipo: 'responderSolicitud', reciboId: recibo.id, decision: 'rechazada', motivo })) setModo('ver'); }} />}
    {modo === 'cerrar' && recibo && <>
      <p>La solicitud se cierra y no cuenta como certificación.</p>
      <Formulario accion="Cerrar solicitud" campos={[
        { id: 'motivo', etiqueta: 'Motivo', opciones: ['No se presentó', 'Se reprogramó', 'Otro'], obligatorio: true },
        { id: 'nota', etiqueta: 'Nota', multilinea: true, maximo: 280 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'cerrarSolicitud', reciboId: recibo.id, motivo: datos.motivo as 'Otro', nota: datos.nota || undefined })) setModo('ver'); }} />
    </>}
    {modo === 'correccion' && recibo && <Formulario accion="Registrar corrección" campos={[{ id: 'texto', etiqueta: 'Qué corregiste', multilinea: true, obligatorio: true, maximo: 400 }]}
      onGuardar={({ texto }) => { if (despachar({ tipo: 'registrarCorreccion', reciboId: recibo.id, texto })) setModo('ver'); }} />}
    {modo === 'carta' && <Formulario accion="Enviar carta" campos={[{ id: 'texto', etiqueta: 'Carta para ' + persona.nombre.split(' ')[0], multilinea: true, obligatorio: true, maximo: 280 }]}
      onGuardar={({ texto }) => { if (despachar({ tipo: 'enviarCarta', operadorId: alumnoId, texto })) setModo('ver'); }} />}
  </Hoja>;
}
