'use client';

// Reconocimientos: las etapas de la ruta como una cifra, las habilidades como filas de /app con su estado en la
// píldora, y las cartas de felicitación. Sin animación propia.
import { lugar } from '@/lib/lab/v2/camino';
import { habilidades } from '@/lib/lab/v2/indice';
import FilaEstado from './FilaEstado';
import ImagenCertificado from './comun/ImagenCertificado';
import { buscarCertificado } from '@/lib/lab/v2/estado';
import PerfilVisibilidad from './PerfilVisibilidad';
import { dia, nombre, textoVigencia, vencimientoDe } from './formato';
import { useMaqueta } from './useMaqueta';

export default function Reconocimientos({ personaId }: { personaId: string }) {
  const { estado, personaId: propia, abrir } = useMaqueta();
  const { etapas } = lugar(personaId, estado);
  const { desbloqueadas, bloqueadas } = habilidades(personaId, estado);
  const cartas = estado.cartas.filter(c => c.para === personaId);
  return <section className="v-bloque m2-reconocimientos" aria-labelledby="m2-reconocimientos">
    <div className="v-bloque-cabecera">
      <h2 id="m2-reconocimientos">Habilidades</h2>
      <p className="m2-handicap">{etapas}</p>
    </div>
    {/* Quién ve las medallas: decide también si van en la tarjeta que se descarga. */}
    {personaId === propia && <PerfilVisibilidad campo="reconocimientos" />}
    <ul className="v-filas">
      {desbloqueadas.map(m => {
        const vence = vencimientoDe(estado, m.reciboId);
        const vigencia = vence ? textoVigencia(vence) : null;
        // En su propio Perfil, cada certificado validado se ve en pequeño y abre su hoja.
        const recibo = personaId === propia ? buscarCertificado(estado, m.reciboId) : undefined;
        return <li className="v-fila" key={m.reciboId}>
          <FilaEstado marca={vigencia && vigencia.estado !== 'vigente' ? 'alerta' : 'ok'} estado={vigencia ? (vigencia.estado === 'vigente' ? 'Vigente' : vigencia.estado === 'por vencer' ? 'Por vencer' : 'Vencida') : 'Validada'}
            texto={`${m.programa} · ${m.equipo}`} nota={vigencia ? vigencia.texto : 'Validada el ' + dia(m.fecha)}
            inicio={recibo && <ImagenCertificado recibo={recibo} vence={vence} forma="miniatura" />} alTocar={recibo ? () => abrir('certificado:' + recibo.id) : undefined} />
        </li>;
      })}
      {bloqueadas.map(m => <li className="v-fila m2-bloqueada" key={m.programa + m.equipo}>
        <FilaEstado marca="neutra" estado="Sin certificado" texto={`${m.programa} · ${m.equipo}`} nota={m.requisito} />
      </li>)}
    </ul>
    {cartas.length > 0 && <div className="m2-cartas-bloque">
      <h3>Cartas de felicitación</h3>
      <ul className="m2-cartas">{cartas.map(c => <li key={c.id}>
        <blockquote>{c.texto}</blockquote>
        <p className="m2-nota">{nombre(c.de)} · {dia(c.fecha)}</p>
      </li>)}</ul>
    </div>}
  </section>;
}
