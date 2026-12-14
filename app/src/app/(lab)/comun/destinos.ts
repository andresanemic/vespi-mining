// A dónde lleva un pendiente del operador: mismo formato de destino que `pendientes` y `proximoPaso`. Un documento y
// una renovación son hojas: se abren sobre la pantalla desde la que se pidieron, sin cambiar de sección.
export function irADestino(destino: string, ir: (seccion: string, detalle?: string | null) => void, abrir: (detalle: string) => void) {
  const [tipo, id] = destino.split(':');
  if (tipo === 'documento' || tipo === 'renovar') abrir(destino);
  else if (tipo === 'necesidad') ir('necesidades', 'necesidad:' + id);
  else if (tipo === 'anuncio') ir('anuncios', destino);
  else ir(tipo);
}
