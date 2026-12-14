import type { Desvio, EstadoDesvio } from './tipos';

const siguiente: Partial<Record<EstadoDesvio, EstadoDesvio>> = { recibido: 'en revisión', 'en revisión': 'cerrado' };

export function moverDesvio(desvio: Desvio, a: EstadoDesvio): Desvio {
  if (siguiente[desvio.estado] !== a) throw new Error('No puedes cambiar a ese estado.');
  return { ...desvio, estado: a };
}
