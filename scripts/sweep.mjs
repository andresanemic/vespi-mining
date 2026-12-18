#!/usr/bin/env node
// Sweeps every versioned file of the repository it runs in for what must not be published: internal
// paths and names, reviewer labels, the owner's name, the interface audit, criterion codes, Stellar
// secret seeds and the Trustless Work key names outside `process.env`. It reads file contents and
// file names, and exits with 1 when it finds anything. It never reads environment files.
//
//   node scripts/sweep.mjs [--extra <file>] [--ref <commit>]
//
// --extra  one more term per line (for example, the names of real mining companies, which are kept
//          outside the repository and passed in here). Matched without case.
// --ref    sweep the tree of that commit instead of the working copy of the versioned files.
//
// Output: one finding per line, tab-separated: class, place (path:line, or path for a file name) and
// the matched text. Compressed documents (inside .docx, or compressed PDF streams) are read as raw
// bytes and not inflated, so a reviewer still opens them.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The plain terms are stored base64-encoded, so that this file does not contain what it looks for.
const decode = s => Buffer.from(s, 'base64').toString('utf8');
const PLAIN = {
  'reviewer-label': ['cmV2aXNvciAx', 'cmV2aXNvciAy'],
  'owner-name': ['QW5kcsOpcw=='],
  'internal-path': ['QUdFTlRTLm1k', 'Q0xBVURFLm1k', 'RkFTRVMubWQ=', 'bG9yZS8=', 'YXJiaXRyYWpl', 'c2FsaWRhcy8=',
    'bm90YXMtdHJhYmFqbw==', 'Q09OVFJJQl8=', 'ZW5jYXJnby0=', 'Y2lmY3oxYWVwemR5', 'M3p2enlxeTJzaGpxNTM=', 'QzovQ2xhdWRl', 'QzpcQ2xhdWRl'],
  'audit': ['YXVkaXRvcsOtYSBkZSBpbnRlcmZheg=='],
  'internal-name': ['SW5zdGF3YXJkcw==', 'VGVsbHVz'],
};
const escape = s => s.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
// Every term matches anywhere, also glued to another word (a camelCase or snake_case identifier). The one
// exception is the internal folder ending in a slash, which needs a word boundary: "explore/" is not a finding.
const BOUNDED = new Set([decode('bG9yZS8=')]);
const plainPattern = term => new RegExp((BOUNDED.has(term) ? '(?<![\\p{L}\\p{N}_])' : '') + escape(term), 'giu');

const RULES = [];
// The vendored kernel ships its upstream NOTICE verbatim, as Apache 2.0 requires; it carries the author's name.
// The README's team line names the author and the hub he leads, on purpose.
const KERNEL_NOTICE = 'app/src/lib/kernel/NOTICE';
for (const [cls, terms] of Object.entries(PLAIN)) for (const t of terms) {
  RULES.push({ cls, re: plainPattern(decode(t)), ...(cls === 'owner-name' ? { skip: path => { const p = path.replaceAll('\\', '/'); return p.endsWith(KERNEL_NOTICE) || p === 'README.md' || p.endsWith('/README.md'); } }
    : cls === 'internal-name' ? { skip: path => /(^|[\\/])README\.md$/.test(path) } : {}) });
}
// The interface audit's finding code, as a whole word and in capitals (lowercase byte runs in binary keys are noise),
// outside the lockfile (a package version contains it).
RULES.push({ cls: 'audit', re: new RegExp('(?<![\\p{L}\\p{N}_-])' + decode('SS00') + '(?![\\p{L}\\p{N}_])', 'gu'), skip: path => path.endsWith('package-lock.json') });
// Criterion codes of the private spec, in any case: BB- or CA- and two digits, VM- and exactly two (certificate ids have three).
RULES.push({ cls: 'criterion-code', re: /(?<![\p{L}\p{N}_])(?:BB|CA)-\d{2}/giu });
RULES.push({ cls: 'criterion-code', re: /(?<![\p{L}\p{N}_])VM-\d{2}(?!\d)/giu });
// A Stellar secret seed: S and 55 base32 characters.
RULES.push({ cls: 'secret', re: /(?<![A-Z2-7])S[A-Z2-7]{55}(?![A-Z2-7])/g });
// The Trustless Work key names (with or without _V2) anywhere but right after `process.env.`.
RULES.push({ cls: 'secret', re: new RegExp('(?<!process\\.env\\.)(?<![\\w])' + decode('VFJVU1RMRVNTX1dPUktfQVBJX0tFWQ==') + '(?:_V2)?(?![\\w])(?!=(?:your-testnet-key|tu-clave-de-testnet)(?![\\w-]))', 'g') });

const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1]; };
for (const [i, a] of args.entries()) {
  if (a.startsWith('--') && !['--extra', '--ref'].includes(a)) { console.error('Unknown option ' + a); process.exit(2); }
  if (['--extra', '--ref'].includes(a) && (args[i + 1] === undefined || args[i + 1].startsWith('--'))) { console.error(a + ' needs a value'); process.exit(2); }
}
const extra = option('--extra');
const ref = option('--ref');
if (extra) {
  for (const line of readFileSync(extra, 'utf8').split(/\r?\n/)) {
    const term = line.trim();
    if (term) RULES.push({ cls: 'extra', re: plainPattern(term) });
  }
}

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const git = (gitArgs, input) => execFileSync('git', gitArgs, { cwd: root, input, maxBuffer: 1 << 30 });

let paths;
let read;
if (ref) {
  paths = git(['ls-tree', '-r', '-z', '--name-only', ref]).toString('utf8').split('\0').filter(Boolean);
  // One batch read of every blob of the commit.
  const out = git(['cat-file', '--batch'], paths.map(p => `${ref}:${p}`).join('\n') + '\n');
  const blobs = new Map();
  let at = 0;
  for (const p of paths) {
    const end = out.indexOf(10, at);
    const size = Number(out.subarray(at, end).toString('latin1').split(' ')[2]);
    blobs.set(p, out.subarray(end + 1, end + 1 + size));
    at = end + 1 + size + 1;
  }
  read = p => blobs.get(p);
} else {
  paths = git(['ls-files', '-z']).toString('utf8').split('\0').filter(Boolean);
  read = p => { try { return readFileSync(join(root, p)); } catch { return null; } };
}

const findings = [];
for (const path of paths) {
  for (const rule of RULES) {
    if (rule.skip?.(path)) continue;
    for (const m of path.normalize('NFC').matchAll(rule.re)) findings.push([rule.cls, path, m[0]]);
  }
  const bytes = read(path);
  if (!bytes) continue;
  const text = bytes.toString('utf8').normalize('NFC');
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
  const lineOf = index => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= index) lo = mid; else hi = mid - 1; } return lo + 1; };
  for (const rule of RULES) {
    if (rule.skip?.(path)) continue;
    for (const m of text.matchAll(rule.re)) findings.push([rule.cls, `${path}:${lineOf(m.index)}`, m[0].replace(/\s+/g, ' ')]);
  }
}

for (const f of findings) console.log(f.join('\t'));
if (findings.length) {
  console.error(`${findings.length} finding${findings.length === 1 ? '' : 's'} in ${new Set(findings.map(f => f[1].replace(/:\d+$/, ''))).size} files`);
  process.exit(1);
}
