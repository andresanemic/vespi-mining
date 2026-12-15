import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { chromium } from 'playwright';
import ts from 'typescript';
// @ts-expect-error Node runs these TypeScript files directly.
import { datesOf, planIssue, requestSecret, withIssued } from './credential.ts';
// @ts-expect-error Node runs these TypeScript files directly.
import { emptyVisit, loadVisit, saveVisit, type VisitStore } from './visit.ts';

const origin = 'http://localhost';
const zkey = '/zk/vigencia_final.zkey';
const appFile = (path: string) => readFileSync(new URL(path, import.meta.url));
const modules = new Set(['proof.ts', 'credential.ts', 'poseidon.ts', 'poseidon-constants.ts', 'tree.ts', 'visit.ts']);

test('Chromium reports a named network error when real snarkjs cannot download the proving key', { timeout: 45_000 }, async () => {
  const data = new Map<string, string>();
  const store: VisitStore = { getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: key => { data.delete(key); } };
  saveVisit(store, emptyVisit());
  const certificationId = 'operator';
  requestSecret(store, certificationId);
  const issue = planIssue(loadVisit(store), { certificationId, equipo: 1, programa: 2, ...datesOf() }, 'C' + 'J'.repeat(55));
  saveVisit(store, withIssued(loadVisit(store), issue));
  const request = { certificationId, root: String(issue.root), equipo: 1 as const, mascara: 15, fechaControl: 20261207, contexto: '123' };

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    let keyRequests = 0;
    let failure: 'abort' | '404' = 'abort';
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const path = url.pathname;
      const file = path.slice(1);
      if (path === '/') {
        return route.fulfill({ contentType: 'text/html', body: `<script type="importmap">{"imports":{"snarkjs":"/snarkjs.js"}}</script>` });
      }
      if (path === '/snarkjs.js') {
        const source = appFile('../../../node_modules/snarkjs/build/snarkjs.min.js');
        return route.fulfill({ contentType: 'text/javascript', body: source.toString() + '\nexport const { groth16 } = snarkjs;' });
      }
      if (path === '/receipts.ts') {
        // The credential was issued in Node. This browser test only reads its witness.
        return route.fulfill({ contentType: 'text/javascript', body: 'export function buildStepReceipt() { throw Error("unexpected receipt"); }' });
      }
      if (modules.has(file)) {
        const body = ts.transpileModule(appFile('./' + file).toString(), {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText;
        return route.fulfill({ contentType: 'text/javascript', body });
      }
      if (path === '/zk/vigencia.wasm') {
        return route.fulfill({ contentType: 'application/wasm', body: appFile('../../../public' + path) });
      }
      if (path === zkey) {
        keyRequests++;
        return failure === 'abort' ? route.abort('failed') : route.fulfill({ status: 404, body: 'not found' });
      }
      return route.abort();
    });
    await page.goto(origin);
    const outcomes = [];
    for (const mode of ['abort', '404'] as const) {
      failure = mode;
      outcomes.push(await page.evaluate(async ({ entries, input }) => {
        const moduleUrl = '/proof.ts';
        const { generateProof } = await import(moduleUrl) as typeof import('./proof');
        for (const [key, value] of entries) sessionStorage.setItem(key, value);
        try {
          await generateProof(input, { store: sessionStorage });
          return { name: 'unexpected success', kind: undefined };
        } catch (error) {
          const e = error as Error & { kind?: string };
          return { name: e.name, kind: e.kind, message: e.message };
        }
      }, { entries: [...data], input: request }));
    }
    assert.equal(keyRequests, 2);
    assert.deepEqual(outcomes.map(({ name, kind }) => ({ name, kind })),
      [{ name: 'ProofError', kind: 'network' }, { name: 'ProofError', kind: 'network' }], JSON.stringify(outcomes));
  } finally {
    await browser.close();
  }
});
