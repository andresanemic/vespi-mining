import type { Persona } from '../three-step';
import type { Destino, Material } from './tipos';

export function paraPersona(destino: Destino, persona: Persona) {
  return destino.tipo === 'todos' || (destino.area === persona.area && (destino.tipo === 'area' || destino.grupo === persona.grupo));
}

export function destinatarios(destino: Destino, personas: Persona[]): string[] {
  return personas.filter(p => p.rol === 'operador' && paraPersona(destino, p)).map(p => p.id);
}

export function lectura(material: Material, lecturas: Record<string, string[]>, personas: Persona[]) {
  const ids = destinatarios(material.destino, personas);
  const confirmados = new Set(lecturas[material.id]);
  const faltan = ids.filter(id => !confirmados.has(id));
  return { leidos: ids.length - faltan.length, total: ids.length, faltan };
}

export function pendienteParaJefatura(material: Material, lecturas: Record<string, string[]>, personas: Persona[], hoy: string): boolean {
  return Date.parse(hoy) - Date.parse(material.publicadoEn) > 7 * 86_400_000 && lectura(material, lecturas, personas).faltan.length > 0;
}

type ArchivoValido = { ok: true; formato: 'pdf' | 'docx' } | { ok: false; error: string };

export function validarArchivo(nombre: string, tipo: string, bytes: number): ArchivoValido {
  const extension = nombre.toLowerCase().split('.').pop();
  const formato = extension === 'pdf' || extension === 'docx' ? extension : null;
  const tipoValido = formato === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (!nombre.includes('.') || !formato || (tipo && tipo !== tipoValido) || !Number.isInteger(bytes) || bytes < 1 || bytes > 10 * 1024 * 1024) {
    return { ok: false, error: 'Sube un PDF o un Word de hasta 10 MB' };
  }
  return { ok: true, formato };
}
