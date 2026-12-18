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
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

type Modo = 'ver' | 'rechazar' | 'cerrar' | 'correccion' | 'certificar' | 'carta';
const MOTIVOS_CIERRE = ['No se presentó', 'Se reprogramó', 'Otro'];

const es = {
  solicitud: 'Solicitud', porAceptar: 'Solicitud por aceptar.', pidio: (quien: string, programa: string, equipo: string) => <> {quien} pidió la evaluación {programa} en {equipo}.</>,
  aceptar: 'Aceptar solicitud', rechazarMotivo: 'Rechazar con motivo', evaluacion: 'Evaluación',
  completar: (campo: string, etapa: 'teorica' | 'practica', paso: number) => <>Completar: {campo.toLowerCase()} ({etapa === 'teorica' ? 'teórica' : 'práctica'}, paso {paso} de 5)</>,
  brecha: 'Brecha', cerrada: 'cerrada', abierta: 'abierta', cerrarBrecha: 'Cerrar brecha', devueltoPor: 'Devuelto por la jefatura', el: ' el ',
  registrarCorreccion: 'Registrar la corrección', paraCertificar: 'Para certificar: ', certificar: 'Certificar', cerrarSin: 'Cerrar sin certificar', firmar: 'Firmar',
  operador: 'Operador', programa: 'Programa', equipo: 'Equipo', resultado: 'Resultado', firmaAnterior: 'Firma anterior', solicitudDe: (quien: string) => 'Solicitud de ' + quien,
  sobre: 'Es la segunda de tres firmas. Después la jefatura revisa las dos firmas y valida o devuelve el certificado con un comentario.',
  quienVe: 'Ven esta firma la persona evaluada, tú y la jefatura del área.', rechazar: 'Rechazar solicitud', enviarCarta: 'Enviar carta',
  sinProgramas: 'Aún sin programas', programas: (lista: string) => 'Programas: ' + lista, sinAbiertas: 'Sin evaluaciones abiertas.', carta: 'Enviar carta de felicitación',
  motivo: 'Motivo', seCierra: 'La solicitud se cierra y no cuenta como certificación.', cerrarSolicitud: 'Cerrar solicitud', motivos: MOTIVOS_CIERRE, nota: 'Nota',
  registrarCorreccionBoton: 'Registrar corrección', queCorregiste: 'Qué corregiste', cartaPara: (quien: string) => 'Carta para ' + quien,
};
const en: typeof es = {
  solicitud: 'Request', porAceptar: 'Request to accept.', pidio: (quien: string, programa: string, equipo: string) => <> {quien} requested the {programa} evaluation on {equipo}.</>,
  aceptar: 'Accept request', rechazarMotivo: 'Decline with a reason', evaluacion: 'Evaluation',
  completar: (campo: string, etapa: 'teorica' | 'practica', paso: number) => <>Complete: {campo.toLowerCase()} ({etapa === 'teorica' ? 'theory' : 'practical'}, step {paso} of 5)</>,
  brecha: 'Gap', cerrada: 'closed', abierta: 'open', cerrarBrecha: 'Close gap', devueltoPor: 'Returned by the supervisor', el: ' on ',
  registrarCorreccion: 'Record the correction', paraCertificar: 'To certify: ', certificar: 'Certify', cerrarSin: 'Close without certifying', firmar: 'Sign',
  operador: 'Operator', programa: 'Program', equipo: 'Equipment', resultado: 'Result', firmaAnterior: 'Previous signature', solicitudDe: (quien: string) => 'Request by ' + quien,
  sobre: 'It is the second of three signatures. Then the supervisor reviews both signatures and validates the certificate or returns it with a comment.',
  quienVe: 'The person evaluated, you and the area’s supervisor see this signature.', rechazar: 'Decline request', enviarCarta: 'Send letter',
  sinProgramas: 'No programs yet', programas: (lista: string) => 'Programs: ' + lista, sinAbiertas: 'No open evaluations.', carta: 'Send a letter of congratulation',
  motivo: 'Reason', seCierra: 'The request is closed and does not count as a certification.', cerrarSolicitud: 'Close request',
  motivos: ['Did not show up', 'Rescheduled', 'Other'], nota: 'Note',
  registrarCorreccionBoton: 'Record correction', queCorregiste: 'What you corrected', cartaPara: (quien: string) => 'Letter for ' + quien,
};
const COPY: Record<Lang, typeof es> = { es, en };

function Evaluacion({ recibo, setModo }: { recibo: Recibo; setModo: (m: Modo) => void }) {
  const { estado, despachar } = useMaqueta();
  const solicitud = estado.solicitudes.find(s => s.recibo.id === recibo.id);
  const etapas = estado.etapas[recibo.id] ?? { teorica: 0, practica: 0 };
  const brecha = estado.brechas[recibo.id];
  const devoluciones = recibo.devoluciones ?? [];
  const correcciones = estado.correcciones[recibo.id] ?? [];
  const impedimentoEs = motivoNoPuedeCertificar(estado, recibo);
  const lang = useLang();
  const t = COPY[lang];
  const impedimento = impedimentoEs && mensaje(impedimentoEs, lang);
  const correccionPendiente = devoluciones.length > correcciones.length;
  // In the demo the instructor arrives and signs: one press accepts the request, completes what is left of the evaluation and opens the signature.
  const certificarAhora = () => {
    const reciboId = recibo.id;
    if (!solicitud?.decision && !despachar({ tipo: 'responderSolicitud', reciboId, decision: 'aceptada' })) return;
    for (const etapa of ['teorica', 'practica'] as const) {
      for (let paso = etapas[etapa] + 1; paso <= 5; paso++) if (!despachar({ tipo: 'completarPasoEtapa', reciboId, etapa, paso })) return;
    }
    if (brecha && !brecha.cerrada && !despachar({ tipo: 'cerrarBrecha', reciboId })) return;
    setModo('certificar');
  };
  if (!solicitud?.decision) return <section className="m2-seccion" aria-label={t.solicitud}>
    <p><strong>{t.porAceptar}</strong>{t.pidio(nombre(recibo.alumnoId), recibo.programa, etiqueta('equipo', recibo.equipo, lang))}</p>
    <div className="m2-acciones">
      <button type="button" className="mobile-action" onClick={certificarAhora}>{t.certificar}</button>
      <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'responderSolicitud', reciboId: recibo.id, decision: 'aceptada' })}>{t.aceptar}</button>
      <button type="button" className="m2-secundario" onClick={() => setModo('rechazar')}>{t.rechazarMotivo}</button>
    </div>
  </section>;
  const etapa = etapas.teorica < 5 ? 'teorica' : etapas.practica < 5 ? 'practica' : null;
  return <section className="m2-seccion" aria-label={t.evaluacion}>
    <AvanceEtapas estado={estado} recibo={recibo} />
    {etapa && <button type="button" className="m2-secundario" onClick={() => despachar({ tipo: 'completarPasoEtapa', reciboId: recibo.id, etapa, paso: etapas[etapa] + 1 })}>
      {t.completar(mensaje(camposEtapa[etapas[etapa]], lang), etapa, etapas[etapa] + 1)}
    </button>}
    {brecha && <p className={brecha.cerrada ? 'm2-nota' : ''}>{t.brecha}<Ayuda clave="brecha" />: {mensaje(brecha.texto, lang)} · {brecha.cerrada ? t.cerrada : t.abierta}
      {!brecha.cerrada && <> <button type="button" className="m2-texto" onClick={() => despachar({ tipo: 'cerrarBrecha', reciboId: recibo.id })}>{t.cerrarBrecha}</button></>}</p>}
    {devoluciones.length > correcciones.length && <div className="m2-devuelta">
      <p><strong>{t.devueltoPor}</strong>{t.el}{conHora(devoluciones.at(-1)!.fecha, lang)}: {lang === 'es' ? <>«{devoluciones.at(-1)!.comentario}»</> : <>“{devoluciones.at(-1)!.comentario}”</>}</p>
      <button type="button" className="m2-secundario" onClick={() => setModo('correccion')}>{t.registrarCorreccion}</button>
    </div>}
    {impedimento && correccionPendiente && <p className="m2-nota" id="m2-falta-certificar">{t.paraCertificar}{impedimento.charAt(0).toLowerCase() + impedimento.slice(1)}</p>}
    <div className="m2-acciones">
      <button type="button" className="mobile-action" disabled={correccionPendiente} aria-describedby={correccionPendiente ? 'm2-falta-certificar' : undefined}
        onClick={certificarAhora}>{t.certificar}</button>
      <button type="button" className="m2-secundario" onClick={() => setModo('cerrar')}>{t.cerrarSin}</button>
    </div>
  </section>;
}

export default function FichaAlumno({ alumnoId, onCerrar }: { alumnoId: string; onCerrar: () => void }) {
  const { estado, despachar, aMano } = useMaqueta();
  const [modo, setModo] = useState<Modo>('ver');
  const persona = buscarPersona(alumnoId);
  const lang = useLang();
  const t = COPY[lang];
  const abiertos = estado.recibos.filter(r => r.alumnoId === alumnoId && siguienteRol(r) && siguienteRol(r) !== 'operador' &&
    !estado.cierres.some(c => c.reciboId === r.id) && estado.solicitudes.find(s => s.recibo.id === r.id)?.decision?.estado !== 'rechazada');
  const recibo = abiertos.find(r => siguienteRol(r) === 'instructor') ?? abiertos[0];
  if (!persona) return null;
  if (modo === 'certificar' && recibo) return <RevisarFirma titulo={t.certificar} frase={fraseFirma(recibo, 'instructor', lang)} boton={t.firmar}
    datos={[
      { etiqueta: t.operador, valor: persona.nombre },
      { etiqueta: t.programa, valor: recibo.programa },
      { etiqueta: t.equipo, valor: etiqueta('equipo', recibo.equipo, lang) },
      { etiqueta: t.resultado, valor: resultadoDe(estado, recibo, lang) },
      { etiqueta: t.firmaAnterior, valor: t.solicitudDe(persona.nombre) },
    ]}
    sobre={t.sobre}
    quienVe={t.quienVe}
    onConfirmar={() => despachar({ tipo: 'certificar', reciboId: recibo.id })} onCerrar={() => setModo('ver')}
    anclaje={{ rol: 'instructor', paso: 'certify', accion: { tipo: 'certificar', reciboId: recibo.id } }} />;
  const titulo = { ver: persona.nombre, rechazar: t.rechazar, cerrar: t.cerrarSin, correccion: t.registrarCorreccion, certificar: persona.nombre, carta: t.enviarCarta }[modo];
  return <Hoja titulo={titulo} ancho="amplio" className="m2-ficha-alumno" animar={aMano} onCerrar={onCerrar}>
    {modo === 'ver' && <>
      {/* Los programas que la persona tiene certificados; el programa «asignado» de los datos no es un dato que tenga. */}
      <p className="m2-nota">{lugarDe(alumnoId, estado) === 'Aún sin programas' ? t.sinProgramas : t.programas(mensaje(lugarDe(alumnoId, estado), lang))}</p>
      {recibo ? <RegistroFirmas recibo={recibo}>{siguienteRol(recibo) === 'instructor' && <Evaluacion recibo={recibo} setModo={setModo} />}</RegistroFirmas>
        : <p className="v-vacio">{t.sinAbiertas}</p>}
      <Reconocimientos personaId={alumnoId} />
      <button type="button" className="m2-texto" onClick={() => setModo('carta')}>{t.carta}</button>
      <FichaPersona personaId={alumnoId} />
    </>}
    {modo === 'rechazar' && recibo && <Formulario accion={t.rechazar} campos={[{ id: 'motivo', etiqueta: t.motivo, multilinea: true, obligatorio: true, maximo: 280 }]}
      onGuardar={({ motivo }) => { if (despachar({ tipo: 'responderSolicitud', reciboId: recibo.id, decision: 'rechazada', motivo })) setModo('ver'); }} />}
    {modo === 'cerrar' && recibo && <>
      <p>{t.seCierra}</p>
      <Formulario accion={t.cerrarSolicitud} campos={[
        { id: 'motivo', etiqueta: t.motivo, opciones: MOTIVOS_CIERRE.map((valor, i) => ({ valor, texto: t.motivos[i] })), obligatorio: true },
        { id: 'nota', etiqueta: t.nota, multilinea: true, maximo: 280 },
      ]} onGuardar={datos => { if (despachar({ tipo: 'cerrarSolicitud', reciboId: recibo.id, motivo: datos.motivo as 'Otro', nota: datos.nota || undefined })) setModo('ver'); }} />
    </>}
    {modo === 'correccion' && recibo && <Formulario accion={t.registrarCorreccionBoton} campos={[{ id: 'texto', etiqueta: t.queCorregiste, multilinea: true, obligatorio: true, maximo: 400 }]}
      onGuardar={({ texto }) => { if (despachar({ tipo: 'registrarCorreccion', reciboId: recibo.id, texto })) setModo('ver'); }} />}
    {modo === 'carta' && <Formulario accion={t.enviarCarta} campos={[{ id: 'texto', etiqueta: t.cartaPara(persona.nombre.split(' ')[0]), multilinea: true, obligatorio: true, maximo: 280 }]}
      onGuardar={({ texto }) => { if (despachar({ tipo: 'enviarCarta', operadorId: alumnoId, texto })) setModo('ver'); }} />}
  </Hoja>;
}
