'use client';

// Inicio de la jefatura: una sola señal, la del día, con los números que la
// explican y «Revisar». Debajo, lo que espera su firma y su revisión. La cifra del área, las listas y la ruta viven
// en Equipo. El saludo dice el área; la abeja de la lupa acompaña la señal.
// Reemplaza un Inicio anterior de cifra y dos listas.
import { porRevisar } from '@/lib/lab/v2/calidad';
import { muestraBienvenida, preguntaPrimeraVez } from '@/lib/lab/v2/guia';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { alDia, pendientes } from '@/lib/lab/v2/indicadores';
import { Escena } from '../comun/Camino';
import { SenalDelDia, useSenales } from '../comun/Senal';
import FilaEstado from '../FilaEstado';
import { siguienteRol } from '@/lib/lab/three-step';
import { persona as buscarPersona, resumenNombres } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';

export default function Inicio() {
  const { estado, personaId, ir, lista } = useMaqueta();
  const area = buscarPersona(personaId)?.area ?? 'Transporte';
  const { senales, revisadas } = useSenales();
  const porValidar = pendientes(estado, 'jefatura', personaId).find(f => f.clave === 'por-validar')?.cantidad ?? 0;
  const revisar = porRevisar(personaId, estado);
  const enCalidad = revisar.length;
  const esperan = estado.recibos.filter(r => siguienteRol(r) === 'jefatura' && buscarPersona(r.alumnoId)?.area === area && !estado.cierres.some(c => c.reciboId === r.id));
  const estaAlDia = lista && alDia(personaId, 'jefatura', estado, FECHA_MAQUETA) && !senales.length;
  const enFranja = preguntaPrimeraVez(personaId, estado) || muestraBienvenida(personaId, estado);
  return <>
    <Escena titulo="m2-portada-titulo" abeja={enFranja ? undefined : senales.length ? 'senal' : 'pausa'} corta alDia={estaAlDia}>
      <h1 id="m2-portada-titulo" data-titulo-seccion data-ancla="titulo" tabIndex={-1}>Área <span className="m2-acento">{area}</span></h1>
      <SenalDelDia />
      {!senales.length && <p className={'m2-camino-frase' + (estaAlDia ? ' m2-al-dia' : '')} data-ancla={revisadas.length ? undefined : 'protagonista'}>{estaAlDia ? 'El área tiene todo al día.' : 'El área no tiene señales por revisar.'}</p>}
    </Escena>
    <section className="v-bloque" aria-labelledby="m2-esperan" data-ancla="accion">
      <h2 id="m2-esperan">Pendientes</h2>
      {porValidar + enCalidad > 0 ? <ul className="v-filas">
        {porValidar > 0 && <li className="v-fila" data-turno="me-toca"><FilaEstado marca="pendiente" texto="Por validar" nota={resumenNombres(esperan.map(r => r.alumnoId))} cifra={porValidar} alTocar={() => ir('validar')} /></li>}
        {enCalidad > 0 && <li className="v-fila"><FilaEstado marca="neutra" texto="Revisión de calidad" nota={resumenNombres(revisar.map(r => r.alumnoId))} cifra={enCalidad} alTocar={() => ir('validar')} /></li>}
      </ul> : <p className="v-vacio">No tienes certificados por validar ni por revisar.</p>}
    </section>
    <Accesos ids={['anuncios']} />
  </>;
}
