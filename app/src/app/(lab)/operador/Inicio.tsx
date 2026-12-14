'use client';

// Inicio del operador: el camino (escena, saludo, lugar en la ruta, próximo paso y una sola acción) y debajo
// «Pendientes» en orden, con las filas de /app (Secciones.tsx). Una píldora aparece solo si distingue la fila.
import CaminoOperador from '../comun/Camino';
import { irADestino } from '../comun/destinos';
import { pendientes } from '@/lib/lab/v2/indicadores';
import FilaEstado from '../FilaEstado';
import { textoVigencia } from '../formato';
import Accesos from '../comun/Accesos';
import { useMaqueta } from '../useMaqueta';

export { irADestino };

export default function Inicio() {
  const { estado, personaId, ir, abrir } = useMaqueta();
  const filas = pendientes(estado, 'operador', personaId);
  return <>
    <CaminoOperador />
    <section className="v-bloque" aria-labelledby="m2-pendientes">
      <div className="v-bloque-cabecera"><h2 id="m2-pendientes">Pendientes{filas.length > 0 && <span className="v-cuenta">{filas.length}</span>}</h2></div>
      {filas.length ? <ul className="v-filas">{filas.map(fila => {
        const renovar = fila.destino.startsWith('renovar');
        return <li className="v-fila" key={fila.clave} data-turno={renovar ? undefined : 'me-toca'}>
          <FilaEstado marca={renovar ? 'alerta' : 'neutra'}
            estado={fila.destino.startsWith('documento') ? 'Sin leer' : renovar ? undefined : fila.estado}
            texto={fila.texto}
            nota={renovar ? textoVigencia(estado.pases.find(p => p.reciboId === fila.destino.slice(8))?.vence ?? '').texto : undefined}
            alTocar={() => irADestino(fila.destino, ir, abrir)} />
        </li>;
      })}</ul> : <p className="v-vacio">No tienes acciones pendientes.</p>}
    </section>
    <Accesos ids={['anuncios']} />
  </>;
}
