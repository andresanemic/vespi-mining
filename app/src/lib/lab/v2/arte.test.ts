// Cada imagen de arte que la app sirve está registrada como aprobada, y su contenido es el registrado. Una
// imagen nueva o cambiada sin pasar por el registro hace fallar esta prueba.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const base = join(process.cwd(), 'src/app/(lab)');
type Fila = { archivo: string; sha256: string };
const registro: Fila[] = JSON.parse(readFileSync(join(base, 'arte/REGISTRO.json'), 'utf8'));
const huella = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex');
const imagenes = (carpeta: string): string[] => readdirSync(carpeta).flatMap(n => {
  const ruta = join(carpeta, n);
  return statSync(ruta).isDirectory() ? imagenes(ruta) : /\.(webp|png|jpe?g|svg|avif)$/i.test(n) ? [ruta] : [];
});
const relativo = (ruta: string) => ruta.slice(base.length + 1).replaceAll('\\', '/');

test('no hay ninguna imagen de arte sin registro, y cada una conserva el contenido aprobado', () => {
  const servidas = [...imagenes(join(base, 'arte')), join(base, 'faena-v1.webp')].map(relativo).sort();
  assert.deepEqual(servidas, registro.map(f => f.archivo).sort(), 'los archivos de arte son exactamente los del registro');
  for (const fila of registro) {
    assert.equal(huella(join(base, fila.archivo)), fila.sha256, `${fila.archivo} cambió desde que se aprobó`);
  }
});
