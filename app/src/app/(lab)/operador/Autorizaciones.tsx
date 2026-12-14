'use client';

// Autorizaciones: todos los certificados validados de la persona, cada uno como su imagen (la de la tarjeta
// descargable) a un tamaño en que se lee el programa, con una línea debajo que dice su estado en palabras y,
// si corresponde, «Renovar». El que da la autorización vigente de un equipo va primero;
// los demás, del más reciente al más antiguo, y los anulados al final. Tocar una abre su hoja.
import { siguienteRol } from '@/lib/lab/three-step';
import { pasesActuales, renovacionAbierta } from '@/lib/lab/v2/indicadores';
import Titulo from '../comun/Titulo';
import ImagenCertificado from '../comun/ImagenCertificado';
import { dia, textoVigencia } from '../formato';
import { useMaqueta } from '../useMaqueta';

export default function Autorizaciones() {
  const { estado, personaId, abrir } = useMaqueta();
  const pases = pasesActuales(estado).filter(p => p.personaId === personaId);
  const certificados = estado.recibos
    .filter(r => r.alumnoId === personaId && !siguienteRol(r) && !estado.cierres.some(c => c.reciboId === r.id))
    .map(recibo => {
      const calidad = estado.calidad[recibo.id];
      return { recibo, pase: pases.find(p => p.reciboId === recibo.id), anulado: calidad?.estado === 'anulada' ? calidad : undefined };
    })
    .sort((a, b) => (a.pase ? 0 : a.anulado ? 2 : 1) - (b.pase ? 0 : b.anulado ? 2 : 1)
      || (a.pase && b.pase ? a.pase.vence.localeCompare(b.pase.vence) : 0)
      || (b.recibo.pasos[2].fecha ?? '').localeCompare(a.recibo.pasos[2].fecha ?? '') || b.recibo.numero.localeCompare(a.recibo.numero));
  return <>
    <Titulo>Autorizaciones</Titulo>
    {certificados.length ? <ul className="m2-certificados">{certificados.map(({ recibo, pase, anulado }) => {
      const vigencia = pase ? textoVigencia(pase.vence) : null;
      // El estado en palabras: el anulado lo dice con su fecha, como la verificación; el que da la autorización, su
      // vigencia; uno cuya autorización ya la da otro certificado del mismo equipo, la fecha en que se validó.
      const texto = anulado ? 'Anulado el ' + (anulado.fecha ? dia(anulado.fecha) : '')
        : vigencia ? vigencia.texto : 'Validado el ' + dia(recibo.pasos[2].fecha!);
      const renovar = vigencia && vigencia.estado !== 'vigente';
      return <li key={recibo.id} data-anulado={anulado ? true : undefined}>
        <button type="button" className="m2-certificado-abrir" onClick={() => abrir('certificado:' + recibo.id)}>
          <ImagenCertificado recibo={recibo} vence={pase?.vence} forma="ficha" />
        </button>
        <p className="m2-certificado-estado">
          <span>{texto}</span>
          {renovar && (renovacionAbierta(estado, personaId, recibo.id)
            ? <span className="m2-certificado-pedida">Renovación pedida</span>
            : <button type="button" className="mobile-text-action" onClick={() => abrir('renovar:' + recibo.id)}>Renovar</button>)}
        </p>
      </li>;
    })}</ul> : <p className="v-vacio">Todavía no tienes autorizaciones.</p>}
  </>;
}
