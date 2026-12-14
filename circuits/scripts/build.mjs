// Compiles the strict circuit, its lax twin for the tamper tests, and the hash helper.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BUILD, compile, laxSource, paths } from './lib.mjs';

mkdirSync(BUILD, { recursive: true });
// circom emits CommonJS witness calculators; this package is ESM.
writeFileSync(path.join(BUILD, 'package.json'), '{ "type": "commonjs" }\n');
compile(paths.source, BUILD);
mkdirSync(path.dirname(paths.lax.source), { recursive: true });
writeFileSync(paths.lax.source, laxSource(readFileSync(paths.source, 'utf8')));
compile(paths.lax.source, path.dirname(paths.lax.source));
compile(paths.hashes.source, path.join(BUILD, 'hashes'));
console.log('built: strict, lax and hash helper in', BUILD);
