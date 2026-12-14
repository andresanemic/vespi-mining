export type Rol = 'operador' | 'instructor' | 'jefatura';

export type Persona = {
  id: string;
  nombre: string;
  rut: string;
  cargo: string;
  area: 'Carguío' | 'Transporte' | 'Servicios' | 'Perforación';
  grupo: 1 | 2 | 3 | 4;
  rol: Rol;
};

export type PasoDeFirma = {
  rol: Rol;
  personaId: string;
  accion: 'pidió' | 'aceptó' | 'certificó' | 'validó';
  fecha?: string;
};

export type Pedido = {
  programa: 'Inicia' | 'Puedo' | 'Más' | 'Avanza';
  tema: string;
  equipo: string;
  alumnoId: string;
};

export type Devolucion = { fecha: string; comentario: string; firmaAnterior: string };

export type EventoFirma = {
  paso: 1 | 2 | 3;
  rol: Rol;
  personaId: string;
  accion: string;
  fecha: string;
  devuelta?: { fecha: string; comentario: string };
};

export type Recibo = Pedido & {
  id: string;
  numero: string;
  comentarioValidacion?: string;
  devoluciones?: Devolucion[];
  pasos: [PasoDeFirma, PasoDeFirma, PasoDeFirma];
};

export type Credencial = { equipo: string; programa: Recibo['programa']; reciboId: string };

export function siguienteRol(recibo: Recibo): Rol | null {
  return recibo.pasos.find(paso => !paso.fecha)?.rol ?? null;
}

export function avanzar(recibo: Recibo, rol: Rol, fecha: string): Recibo {
  const turno = recibo.pasos.findIndex(paso => !paso.fecha);
  if (recibo.pasos[turno]?.rol !== rol) throw new Error('No le toca a ' + rol);
  const pasos: Recibo['pasos'] = [...recibo.pasos];
  pasos[turno] = { ...pasos[turno], fecha };
  return { ...recibo, pasos };
}

export function completo(recibo: Recibo): boolean {
  return siguienteRol(recibo) === null;
}

export function devolver(recibo: Recibo, comentario: string, fecha: string): Recibo {
  const razon = comentario.trim();
  if (!razon) throw new Error('Escribe un comentario para devolver el certificado.');
  const [operador, instructor, jefatura] = recibo.pasos;
  if (siguienteRol(recibo) !== 'jefatura' || !instructor.fecha) {
    throw new Error('La devolución requiere que el certificado esté en jefatura.');
  }
  return {
    ...recibo,
    pasos: [operador, { ...instructor, fecha: undefined }, jefatura],
    devoluciones: [...(recibo.devoluciones ?? []), { fecha, comentario: razon, firmaAnterior: instructor.fecha }],
  };
}

export function historial(recibo: Recibo): EventoFirma[] {
  const eventos: EventoFirma[] = [];
  for (const paso of [1, 2, 3] as const) {
    const { rol, personaId, accion, fecha } = recibo.pasos[paso - 1];
    if (paso === 2) {
      for (const devolucion of recibo.devoluciones ?? []) {
        eventos.push({
          paso, rol, personaId, accion, fecha: devolucion.firmaAnterior,
          devuelta: { fecha: devolucion.fecha, comentario: devolucion.comentario },
        });
      }
    }
    if (fecha) eventos.push({ paso, rol, personaId, accion, fecha });
  }
  return eventos;
}

export function credencialesDe(alumnoId: string, recibos: Recibo[]): Credencial[] {
  return recibos.filter(recibo => recibo.alumnoId === alumnoId && completo(recibo))
    .map(({ equipo, programa, id }) => ({ equipo, programa, reciboId: id }));
}
