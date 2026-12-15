// The sweep finds what must never reach the public repository. It is proven first against b872fb3, the
// imported tree, where the known residue lives; then it must come out clean on the current tree.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const sweep = fileURLToPath(new URL('./sweep.mjs', import.meta.url));
// Runs the sweep in a working directory: this repository by default.
const runIn = (cwd, ...args) => {
  const r = spawnSync(process.execPath, [sweep, ...args], { encoding: 'utf8', cwd });
  // One finding per line: class, place (path:line, or path for a file name), and the matched text.
  const findings = r.stdout.split('\n').filter(Boolean).map(line => {
    const [cls, place, text] = line.split('\t');
    return { cls, place, text };
  });
  return { status: r.status, findings, stderr: r.stderr };
};
const run = (...args) => runIn(undefined, ...args);
const count = (findings, cls, pred = () => true) => findings.filter(f => f.cls === cls && pred(f)).length;

test('against b872fb3 it finds the five known classes of residue', () => {
  const { status, findings, stderr } = run('--ref', 'b872fb3');
  assert.equal(status, 1, stderr);
  // Reviewer labels: nine of each in the browser suite.
  assert.equal(count(findings, 'reviewer-label'), 18);
  // The owner's name: three comments in screens and one in the suite.
  assert.deepEqual(findings.filter(f => f.cls === 'owner-name').map(f => f.place.replace(/:\d+$/, '').split('/').pop()).sort(),
    ['ImagenCertificado.tsx', 'Inicio.tsx', 'index.ts', 'lab-minera-v2.mjs']);
  // Internal paths: fourteen references to the V1 prototype folder, and the hidden route in contents and file names.
  assert.equal(count(findings, 'internal-path', f => /^cifcz/i.test(f.text)), 14);
  assert.ok(count(findings, 'internal-path', f => f.place.endsWith('src/app/page.tsx:4')) === 1, 'the root redirect names the hidden route');
  assert.ok(count(findings, 'internal-path', f => !/:\d+$/.test(f.place)) > 80, 'file names under the hidden route are findings');
  // The interface audit: one mention in a comment that breaks across lines, one in v2.css, and its finding code.
  assert.equal(count(findings, 'audit', f => f.place.includes('Verificar.tsx')), 2);
  assert.equal(count(findings, 'audit', f => f.place.includes('v2.css')), 1);
  assert.equal(count(findings, 'audit', f => f.place.includes('package-lock.json')), 0, 'the finding code inside a package version is not a finding');
  // The facade file: its name, and the stylesheet that loads it (the path is stored base64-encoded, as in sweep.mjs).
  const facade = Buffer.from('YXBwL3B1YmxpYy9jb250cmlidXRpb25zL3RlbGx1cy1mYWNoYWRhLndlYnA=', 'base64').toString('utf8');
  assert.equal(count(findings, 'internal-name', f => f.place === facade), 1);
  assert.equal(count(findings, 'internal-name', f => f.place.startsWith('app/src/app/app/mobile.css:')), 1);
});

test('the current tree is clean', () => {
  const { status, findings, stderr } = run();
  assert.deepEqual(findings, [], stderr);
  assert.equal(status, 0);
});

test('a Stellar secret seed and a Trustless Work key name outside process.env are findings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sweep-keys-'));
  try {
    // Built at run time, so that no seed-shaped string or bare key name lives in this file.
    const seed = 'S' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.repeat(2).slice(0, 55);
    const name = Buffer.from('VFJVU1RMRVNTX1dPUktfQVBJX0tFWQ==', 'base64').toString('utf8');
    writeFileSync(join(dir, 'leak.ts'), [`const seed = '${seed}';`, `const bare = '${name}_V2';`, `const read = process.env.${name};`, `const pub = 'G${seed.slice(1)}';`].join('\n'));
    spawnSync('git', ['init', '-q'], { cwd: dir });
    spawnSync('git', ['add', 'leak.ts'], { cwd: dir });
    const { status, findings } = runIn(dir);
    assert.equal(status, 1);
    assert.deepEqual(findings.filter(f => f.cls === 'secret').map(f => f.place), ['leak.ts:1', 'leak.ts:2']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('--extra adds terms from a file, without case', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sweep-'));
  try {
    const list = join(dir, 'terms.txt');
    const absent = ['absent', 'term', String(Date.now())].join('-');
    writeFileSync(list, absent + '\nvespi mining\n');
    const { status, findings } = run('--extra', list);
    assert.equal(status, 1);
    assert.ok(count(findings, 'extra', f => /^vespi mining$/i.test(f.text)) > 0);
    assert.equal(count(findings, 'extra', f => f.text === absent), 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a term glued to another word and a lowercase criterion code are findings; explore/ and a certificate id are not', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sweep-glued-'));
  try {
    // Built at run time, so that this file holds none of the terms it seeds.
    const name = Buffer.from('VGVsbHVz', 'base64').toString('utf8');
    const codes = [['bb', '34'], ['ca', '07'], ['vm', '12']].map(c => c.join('-'));
    const lines = [
      `const logo${name} = 1;`,
      `const foto_${name.toLowerCase()} = 2;`,
      `// ${codes.join(' and ')}`,
      `import x from './explore/index.ts'; // ${['vm', '123'].join('-')} is a certificate id`,
    ];
    writeFileSync(join(dir, 'glued.ts'), lines.join('\n'));
    spawnSync('git', ['init', '-q'], { cwd: dir });
    spawnSync('git', ['add', 'glued.ts'], { cwd: dir });
    const { status, findings } = runIn(dir);
    assert.equal(status, 1);
    assert.deepEqual(findings.filter(f => f.cls === 'internal-name').map(f => f.place), ['glued.ts:1', 'glued.ts:2']);
    assert.deepEqual(findings.filter(f => f.cls === 'criterion-code').map(f => f.text).sort(), codes);
    assert.equal(findings.filter(f => f.place === 'glued.ts:4').length, 0, 'explore/ and a three-digit certificate id are not findings');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
