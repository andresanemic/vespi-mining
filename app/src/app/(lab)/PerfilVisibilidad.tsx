'use client';

// Visibilidad campo por campo (Connect D1): cada dato del perfil es «Visible para el área» o «Privado».
// Portado de V1/Segmentado.tsx (dos segmentos con pulgar), con radios nativos para que flechas,
// Tab y lector de pantalla funcionen sin código propio. Referencia: 048-claymorphism-kit.html:170-174.
import type { CampoPerfil, Visibilidad } from '@/lib/lab/v2/tipos';
import { useMaqueta } from './useMaqueta';

export const etiquetaCampo: Record<CampoPerfil, string> = {
  rut: 'RUT', cargo: 'Cargo', grupo: 'Grupo', autorizaciones: 'Autorizaciones', reconocimientos: 'Reconocimientos',
  contacto: 'Contacto', domicilio: 'Domicilio', historia: 'Historia personal', cv: 'CV y estudios', documentos: 'Documentos personales',
};

export default function PerfilVisibilidad({ campo }: { campo: CampoPerfil }) {
  const { estado, personaId, despachar } = useMaqueta();
  const actual = estado.perfiles.find(p => p.personaId === personaId)?.visibilidad[campo] ?? 'privado';
  const opciones: [Visibilidad, string][] = [['area', 'Visible para el área'], ['privado', 'Privado']];
  return <div className="m2-segmentado" role="radiogroup" aria-label={etiquetaCampo[campo] + ': quién lo ve'}>
    {opciones.map(([valor, texto]) => <label key={valor} data-activo={actual === valor || undefined}>
      <input type="radio" name={'visibilidad-' + campo} value={valor} checked={actual === valor}
        onChange={() => despachar({ tipo: 'cambiarVisibilidad', campo, visibilidad: valor })} />
      <span>{texto}</span>
    </label>)}
  </div>;
}
