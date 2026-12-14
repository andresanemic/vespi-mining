'use client';

// Inicio del instructor (aprobado por el dueño del producto): la escena con el saludo y una sola acción, «Pendientes» con contadores,
// más la lectura de lo que publicó. Forma del Inicio de /app (Secciones.tsx), sin accesos redondos.
import { muestraBienvenida, preguntaPrimeraVez } from '@/lib/lab/v2/guia';
import { SenalDelDia } from '../comun/Senal';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { alDia, alumnosConPendiente, pendientes } from '@/lib/lab/v2/indicadores';
import { CaretRight } from '@phosphor-icons/react';
import { Escena, GrupoEnRuta } from '../comun/Camino';
import FilaEstado from '../FilaEstado';
import { LecturaDocumento } from '../VisorMaterial';
import { primerNombre, resumenNombres } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';

export default function Inicio() {
  const { estado, personaId, ir, lista } = useMaqueta();
  const filas = pendientes(estado, 'instructor', personaId);
  const total = filas.reduce((suma, f) => suma + f.cantidad, 0);
  const propios = estado.materiales.filter(m => m.autorId === personaId);
  // La frase no dice «al día» si a alguien del grupo le falta algo.
  const faltan = alumnosConPendiente(estado, personaId).length;
  const enFranja = preguntaPrimeraVez(personaId, estado) || muestraBienvenida(personaId, estado);
  // «Todo al día»: nada espera al instructor y a nadie de su grupo le falta algo.
  const estaAlDia = lista && alDia(personaId, 'instructor', estado, FECHA_MAQUETA) && !faltan;
  const frase = total ? `Tienes ${total === 1 ? 'un pendiente' : total + ' pendientes'} con tus alumnos.`
    : faltan ? (faltan === 1 ? 'Una persona de tu grupo tiene algo pendiente.' : `${faltan} personas de tu grupo tienen algo pendiente.`)
    : 'Tu grupo tiene todo al día.';
  return <>
    <Escena titulo="m2-portada-titulo" abeja={enFranja ? undefined : estaAlDia ? 'pausa' : 'instructora'} corta alDia={estaAlDia}>
      <h1 id="m2-portada-titulo" data-titulo-seccion data-ancla="titulo" tabIndex={-1}>Hola, <span className="m2-acento">{primerNombre(personaId)}</span></h1>
      <p className={'m2-camino-frase' + (estaAlDia ? ' m2-al-dia' : '')}>{frase}</p>
      <GrupoEnRuta />
      <button type="button" className="mobile-action v-accion" onClick={() => ir('documentos', 'publicar')}>Publicar documento<CaretRight aria-hidden="true" size={18} /></button>
    </Escena>
    <SenalDelDia rotulo="Te señalo" principal={false} />
    <section className="v-bloque" aria-labelledby="m2-pendientes" data-ancla="accion">
      <div className="v-bloque-cabecera"><h2 id="m2-pendientes">Pendientes{total > 0 && <span className="v-cuenta">{total}</span>}</h2></div>
      {filas.length ? <ul className="v-filas">{filas.map(f => <li className="v-fila" key={f.clave} data-turno="me-toca">
        <FilaEstado marca={f.clave === 'devoluciones' ? 'alerta' : 'pendiente'} texto={f.texto} cifra={f.cantidad} nota={f.quienes ? resumenNombres(f.quienes) : undefined}
          alTocar={() => f.destino.startsWith('necesidad:') ? ir('necesidades', f.destino) : ir(f.destino, f.clave === 'solicitudes' ? 'solicitudes' : f.clave === 'evaluaciones' ? 'en-curso' : null)} />
      </li>)}</ul> : <p className="v-vacio">No tienes acciones pendientes.</p>}
    </section>
    {propios.length > 0 && <section className="v-bloque" aria-labelledby="m2-lecturas">
      <h2 id="m2-lecturas">Documentos publicados</h2>
      <ul className="v-filas">{propios.map(m => <li className="v-fila" key={m.id}>
        <FilaEstado marca="neutra" texto={m.titulo} alTocar={() => ir('documentos', 'documento:' + m.id)} />
        <div className="m2-lectura-fila"><LecturaDocumento material={m} /></div>
      </li>)}</ul>
    </section>}
    <Accesos ids={['anuncios']} />
  </>;
}
