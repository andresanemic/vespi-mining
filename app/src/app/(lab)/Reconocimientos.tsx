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
import { useLang, type Lang } from '@/lib/i18n';
import { etiqueta } from '@/lib/lab/v2/etiquetas';
import { mensaje } from '@/lib/lab/v2/mensajes';

const es = {
  habilidades: 'Habilidades', vigente: 'Vigente', porVencer: 'Por vencer', vencida: 'Vencida', validada: 'Validada',
  validadaEl: 'Validada el ', sinCertificado: 'Sin certificado', cartas: 'Cartas de felicitación',
};
const en: typeof es = {
  habilidades: 'Skills', vigente: 'Valid', porVencer: 'Expiring soon', vencida: 'Expired', validada: 'Validated',
  validadaEl: 'Validated on ', sinCertificado: 'No certificate', cartas: 'Letters of congratulation',
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Reconocimientos({ personaId }: { personaId: string }) {
  const { estado, personaId: propia, abrir } = useMaqueta();
  const { etapas } = lugar(personaId, estado);
  const { desbloqueadas, bloqueadas } = habilidades(personaId, estado);
  const cartas = estado.cartas.filter(c => c.para === personaId);
  const lang = useLang();
  const t = COPY[lang];
  return <section className="v-bloque m2-reconocimientos" aria-labelledby="m2-reconocimientos">
    <div className="v-bloque-cabecera">
      <h2 id="m2-reconocimientos">{t.habilidades}</h2>
      <p className="m2-handicap">{mensaje(etapas, lang)}</p>
    </div>
    {/* Quién ve las medallas: decide también si van en la tarjeta que se descarga. */}
    {personaId === propia && <PerfilVisibilidad campo="reconocimientos" />}
    <ul className="v-filas">
      {desbloqueadas.map(m => {
        const vence = vencimientoDe(estado, m.reciboId);
        const vigencia = vence ? textoVigencia(vence, lang) : null;
        // En su propio Perfil, cada certificado validado se ve en pequeño y abre su hoja.
        const recibo = personaId === propia ? buscarCertificado(estado, m.reciboId) : undefined;
        return <li className="v-fila" key={m.reciboId}>
          <FilaEstado marca={vigencia && vigencia.estado !== 'vigente' ? 'alerta' : 'ok'} estado={vigencia ? (vigencia.estado === 'vigente' ? t.vigente : vigencia.estado === 'por vencer' ? t.porVencer : t.vencida) : t.validada}
            texto={`${m.programa} · ${etiqueta('equipo', m.equipo, lang)}`} nota={vigencia ? vigencia.texto : t.validadaEl + dia(m.fecha, lang)}
            inicio={recibo && <ImagenCertificado recibo={recibo} vence={vence} forma="miniatura" />} alTocar={recibo ? () => abrir('certificado:' + recibo.id) : undefined} />
        </li>;
      })}
      {bloqueadas.map(m => <li className="v-fila m2-bloqueada" key={m.programa + m.equipo}>
        <FilaEstado marca="neutra" estado={t.sinCertificado} texto={`${m.programa} · ${etiqueta('equipo', m.equipo, lang)}`} nota={mensaje(m.requisito, lang)} />
      </li>)}
    </ul>
    {cartas.length > 0 && <div className="m2-cartas-bloque">
      <h3>{t.cartas}</h3>
      <ul className="m2-cartas">{cartas.map(c => <li key={c.id}>
        <blockquote>{mensaje(c.texto, lang)}</blockquote>
        <p className="m2-nota">{nombre(c.de)} · {dia(c.fecha, lang)}</p>
      </li>)}</ul>
    </div>}
  </section>;
}
