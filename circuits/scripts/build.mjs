// Compiles the strict circuit, its lax twins for the tamper tests, and the hash helper.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BUILD, compile, laxPathSource, laxSource, paths } from './lib.mjs';

mkdirSync(BUILD, { recursive: true });
// circom emits CommonJS witness calculators; this package is ESM.
writeFileSync(path.join(BUILD, 'package.json'), '{ "type": "commonjs" }\n');
compile(paths.source, BUILD);
const strict = readFileSync(paths.source, 'utf8');
for (const [twin, transform] of [[paths.lax, laxSource], [paths.laxPath, laxPathSource]]) {
  mkdirSync(path.dirname(twin.source), { recursive: true });
  writeFileSync(twin.source, transform(strict));
  compile(twin.source, path.dirname(twin.source));
}
compile(paths.hashes.source, path.join(BUILD, 'hashes'));
console.log('built: strict, two lax twins and hash helper in', BUILD);
