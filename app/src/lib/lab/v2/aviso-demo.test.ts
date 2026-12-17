import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

// The demo notice is on the demo landing and on every screen that signs or pays. A screen signs when it shows
// the sign button (data-revisar-firma) or opens «Review before signing»; it pays when it calls the payment
// (A5 adds those). The search reads the screens' sources, so a new signing screen cannot slip by.
const carpeta = new URL('../../../app/(lab)/', import.meta.url);
const fuentes = readdirSync(carpeta, { recursive: true }).map(String).filter(f => f.endsWith('.tsx'))
  .map(f => ({ archivo: f.replaceAll('\\', '/'), texto: readFileSync(new URL(f.replaceAll('\\', '/'), carpeta), 'utf8') }));
const lleva = (texto: string) => /<AvisoDemo\b/.test(texto);

test('every screen that signs carries the demo notice, and the demo landing does not', () => {
  const revisar = fuentes.find(f => f.archivo === 'RevisarFirma.tsx')!;
  assert.ok(lleva(revisar.texto), 'Review before signing carries the notice');
  const firman = fuentes.filter(f => f.archivo !== 'RevisarFirma.tsx' && f.archivo !== 'comun/FirmaPasskey.tsx' && f.archivo !== 'comun/AvisoDemo.tsx' &&
    (/data-revisar-firma/.test(f.texto) || /pagar|\bpay\(/i.test(f.texto) && /<button/.test(f.texto) && /escrow|Trustless/i.test(f.texto)));
  assert.deepEqual(firman.filter(f => !lleva(f.texto)).map(f => f.archivo), [], 'screens that sign or pay without the notice');
  const conRevisar = fuentes.filter(f => /<RevisarFirma\b/.test(f.texto)).map(f => f.archivo).sort();
  assert.deepEqual(conRevisar, ['comun/SolicitarEvaluacion.tsx', 'instructor/FichaAlumno.tsx', 'jefatura/Validar.tsx'], 'the three signing steps go through Review before signing');
  assert.equal(lleva(fuentes.find(f => f.archivo === 'Ingreso.tsx')!.texto), false, 'the demo landing has no transaction notice');
});
