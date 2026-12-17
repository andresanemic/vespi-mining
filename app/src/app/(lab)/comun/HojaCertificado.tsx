'use client';

// Certificado abierto desde cualquier lista. Uno validado abre con su imagen, dibujada como la tarjeta descargable
// Debajo, una sola acción principal y, si hay otra, como
// acción de texto en su propia línea; el registro de firmas, los datos y «qué no acredita», plegados. Uno que
// todavía no tiene sus tres firmas, o uno anulado, muestra su registro: personas y lo firmado primero. Si la
// autorización está por vencer o vencida, «Renovar» abre el pedido ya armado (o el pedido abierto).
import { siguienteRol } from '@/lib/lab/three-step';
import { buscarCertificado, pedidoAbierto } from '@/lib/lab/v2/estado';
import DescargarCertificado from '../DescargarCertificado';
import Hoja from '../Hoja';
import Ayuda from './Ayuda';
import ImagenCertificado from './ImagenCertificado';
import RegistroFirmas from '../RegistroFirmas';
import { textoVigencia, vencimientoDe } from '../formato';
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { useMaqueta } from '../useMaqueta';
import { useFirma } from './firmas';
import { ValidationResult } from './FirmaPasskey';
import { NextRole } from '../payment/PaymentParts';
import { claveDe } from '@/lib/lab/v2/anclajes';

const es = { certificado: 'Certificado', noDisponible: 'Este certificado ya no está disponible.', verPedido: 'Ver pedido de renovación', renovar: 'Renovar',
  next: 'Qué sigue: la mandante crea el mes y define los cupos.' };
const en: typeof es = { certificado: 'Certificate', noDisponible: 'This certificate is no longer available.', verPedido: 'See the renewal request', renovar: 'Renew',
  next: 'What’s next: the principal opens the period and sets the slots.' };
const COPY: Record<Lang, typeof es> = { es, en };

export default function HojaCertificado({ id, onCerrar, sellar = false, accion }: { id: string; onCerrar: () => void; sellar?: boolean; accion?: React.ReactNode }) {
  const { estado, rol, personaId, abrir, aMano } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const validation = useFirma(claveDe(id, 'validate'));
  const recibo = buscarCertificado(estado, id);
  if (!recibo) return <Hoja titulo={t.certificado} onCerrar={onCerrar}><p>{t.noDisponible}</p></Hoja>;
  const anulado = estado.calidad[recibo.id]?.estado === 'anulada';
  const validado = !siguienteRol(recibo) && !anulado;
  const vence = vencimientoDe(estado, recibo.id);
  const porRenovar = vence && textoVigencia(vence).estado !== 'vigente';
  const propio = rol === 'operador' && recibo.alumnoId === personaId;
  const abierto = propio && porRenovar ? pedidoAbierto(estado, personaId, recibo.programa, recibo.equipo) : undefined;
  // Una sola acción primaria: «Renovar» cuando corresponde; si no, «Descargar certificado». Lo demás, como
  // acción de texto (plan, Restricciones globales). «Destacar en mi perfil» vive en el Perfil.
  const primaria = propio && porRenovar
    ? abierto ? <button type="button" className="mobile-action" onClick={() => abrir('certificado:' + abierto.recibo.id)}>{t.verPedido}</button>
      : <button type="button" className="mobile-action" onClick={() => abrir('renovar:' + recibo.id)}>{t.renovar}</button>
    : validado ? <DescargarCertificado recibo={recibo} primaria /> : null;
  const secundaria = propio && porRenovar && validado ? <DescargarCertificado recibo={recibo} /> : null;
  // Lo que la imagen dice no se repite a la vista: la hoja se titula «Certificado» y lo demás queda plegado.
  // El signo de «Qué acredita un certificado» va junto al título: el registro, donde estaba, queda plegado.
  // La imagen y lo que la acompaña van en una sola columna del ancho de la imagen: comparten eje también en
  // escritorio, donde antes la imagen iba al centro y las acciones a la izquierda.
  if (validado) return <Hoja titulo={t.certificado} ayuda={<Ayuda clave="certificado" />} animar={aMano} ancho="amplio" onCerrar={onCerrar}>
    <div className="m2-certificado-columna">
      <ImagenCertificado recibo={recibo} vence={vence ?? undefined} />
      {sellar && <ValidationResult result={validation.result} />}
      {sellar && validation.result === 'issued' && <NextRole role="mandante" section="pagos">{t.next}</NextRole>}
      {accion ?? (primaria && <div className="m2-acciones m2-certificado-acciones">{primaria}{secundaria}</div>)}
      <RegistroFirmas recibo={recibo} sellar={sellar} plegado />
    </div>
  </Hoja>;
  // Un certificado anulado se puede leer, con su motivo; no se descarga ni se renueva como si siguiera vigente.
  return <Hoja titulo={etiqueta('equipo', recibo.equipo, lang) + ' · ' + recibo.programa} animar={aMano} ancho="amplio" onCerrar={onCerrar}>
    <RegistroFirmas recibo={recibo} sellar={sellar} accion={accion ?? (primaria && <div className="m2-acciones">{primaria}</div>)} />
  </Hoja>;
}
