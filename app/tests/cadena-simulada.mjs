// A simulated Stellar testnet for the walk-through tests, injected in the page before the app loads.
// The app reads window.__vespiCadenaPrueba and passes it to browserChain (src/lib/chain/config.ts): the same
// dependencies the chain layer takes in its own tests (net, chain, makePort, readAnchored). Without it, the app
// talks to the real testnet; the case that creates a real wallet runs without this file.
//
// The page controls the simulation through window.__vespiSim (faucet, passkey, network) and reads what
// happened there (how many times the passkey was asked, what was anchored). Its chain lives in the tab's
// sessionStorage, so a reload sees the same chain. The errors copy the shapes the real libraries throw, as
// the chain layer's review recorded them: the browser's NotAllowedError for a dismissed passkey, a fetch
// TypeError for a network cut, friendbot's HTTP error text.

/** Runs in the page (addInitScript). `opciones.conLlaves`: the three roles already have their passkey, so a
 * signature is one tap, as the walk-through cases written before the passkeys expect. */
export function simulacion(opciones) {
  const CLAVE = '__vespi-sim-cadena';
  const VISITA = 'vespi-mining-visit-1';
  const leer = () => JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null') ?? { cuentas: [], desplegadas: [], anclados: [], txs: {} };
  const escribir = (c) => sessionStorage.setItem(CLAVE, JSON.stringify(c));
  const azar = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
  const issuer = () => 'C' + Array.from(crypto.getRandomValues(new Uint8Array(55)), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[b % 32]).join('');
  const control = window.__vespiSim = {
    grifo: 'ok', passkey: 'ok', envio: 'ok', red: 'ok', soltar: false, passkeys: true,
    ...JSON.parse(sessionStorage.getItem('__vespi-sim-control') ?? '{}'),
    // What the passkey and the faucet were asked, across reloads of the tab.
    llamadas: JSON.parse(sessionStorage.getItem('__vespi-sim-llamadas') ?? '{"crear":0,"firmar":0,"grifo":0}'),
    ...(opciones?.control ?? {}),
  };
  if (control.passkeys === false) { try { delete window.PublicKeyCredential; } catch {} window.PublicKeyCredential = undefined; }
  else if (typeof window.PublicKeyCredential !== 'function') window.PublicKeyCredential = function PublicKeyCredential() {};

  if (opciones?.conLlaves && sessionStorage.getItem(VISITA) === null) {
    const c = leer();
    const fee = { publicKey: 'G' + azar(27).toUpperCase(), secret: 'S' + azar(27).toUpperCase() };
    const wallets = {};
    for (const rol of ['operador', 'instructor', 'jefatura']) {
      wallets[rol] = { contractId: issuer(), credentialId: 'cred-' + azar(8) };
      c.desplegadas.push(wallets[rol].contractId);
    }
    c.cuentas.push(fee.publicKey);
    escribir(c);
    sessionStorage.setItem(VISITA, JSON.stringify({ feeAccount: fee, wallets, credentials: {}, demoCrew: [], leaves: [], pending: [] }));
  }

  const contar = (k) => { control.llamadas[k]++; sessionStorage.setItem('__vespi-sim-llamadas', JSON.stringify(control.llamadas)); };
  const cancelada = () => new DOMException('The operation either timed out or was not allowed.', 'NotAllowedError');
  const esperar = (ms) => new Promise(ok => setTimeout(ok, ms));
  const anclar = (tx) => {
    const c = leer();
    const t = c.txs[tx];
    if (t && !t.applied) {
      if (t.hash && !c.anclados.includes(t.signer + '|' + t.hash)) c.anclados.push(t.signer + '|' + t.hash);
      if (t.call) {
        c.roots ??= {};
        c.revoked ??= {};
        const args = t.call.args;
        c.roots[t.signer] = args[t.call.method === 'issue' ? 1 : 2].bytes32;
        if (t.call.method === 'revoke') c.revoked[t.signer + '|' + args[1].u32] = true;
      }
      t.applied = true;
    }
    escribir(c);
  };

  const chain = {
    isAnchored: async (signer, hash) => {
      if (control.registryRead === 'offline') throw new TypeError('Failed to fetch');
      return leer().anclados.includes(signer + '|' + hash);
    },
    async waitForTransaction(tx, ms) {
      const t0 = Date.now();
      for (;;) {
        const red = control.red;
        if (red === 'corte') throw new TypeError('Failed to fetch');
        if (red === 'error') return 'FAILED';
        if (red === 'ok' || (red === 'lenta' && control.soltar)) { anclar(tx); return 'SUCCESS'; }
        if (Date.now() - t0 > ms) return 'TIMEOUT';
        await esperar(100);
      }
    },
  };
  function send(wallet, hash, call, onSent) {
    const tx = azar(32);
    const c = leer();
    c.txs[tx] = { signer: wallet.contractId, hash, call };
    escribir(c);
    onSent?.(tx);
    return { txHash: tx };
  }
  async function sign() {
    contar('firmar');
    await esperar(control.demoraPasskey ?? 150);
    if (control.passkey === 'cancela') throw new Error('nothing was sent', { cause: cancelada() });
    if (control.envio === 'rechaza') throw new Error('nothing was sent', { cause: new Error('SubmissionError: AAAAAAAAAGT////7AAAAAA==') });
  }
  window.__vespiCadenaPrueba = {
    net: {
      newKeypair: () => ({ publicKey: 'G' + azar(27).toUpperCase(), secret: 'S' + azar(27).toUpperCase() }),
      accountExists: async (pk) => { if (control.lectura === 'falla') throw new TypeError('Failed to fetch'); return leer().cuentas.includes(pk); },
      friendbot: async (pk) => {
        contar('grifo');
        if (control.grifo === 'falla') throw new Error('friendbot answered 503: Service Unavailable');
        const c = leer(); c.cuentas.push(pk); escribir(c);
      },
      createAccounts: async (_fee, to) => { const c = leer(); c.cuentas.push(...to.map(a => a.publicKey)); escribir(c); return { hash: azar(32) }; },
    },
    makePort: () => ({
      async create(_rol, onCreated) {
        contar('crear');
        await esperar(control.demoraPasskey ?? 150);
        if (control.passkey === 'cancela') throw new Error('nothing was sent', { cause: cancelada() });
        const w = { contractId: issuer(), credentialId: 'cred-' + azar(8) };
        onCreated?.(w);
        await esperar(control.demoraDespliegue ?? 150);
        const c = leer(); c.desplegadas.push(w.contractId); escribir(c);
        return { ...w, deployed: true };
      },
      isDeployed: async (id) => leer().desplegadas.includes(id),
      async signAnchor(_rol, wallet, hash, onSent) {
        await sign();
        return send(wallet, hash, undefined, onSent);
      },
      async invoke(_role, wallet, call, onSent) {
        if (call.method !== 'issue' && call.method !== 'revoke') throw new Error('Unexpected registry call');
        await sign();
        return send(wallet, call.method === 'issue' ? call.args[2].bytes32 : undefined, call, onSent);
      },
    }),
    chain,
    registry: {
      ...chain,
      isAnchored: (signer, hash) => control.registryBehind ? Promise.resolve(false) : chain.isAnchored(signer, hash),
      currentRoot: async signer => {
        if (control.registryRead === 'offline') throw new TypeError('Failed to fetch');
        return control.registryRoot ?? leer().roots?.[signer] ?? null;
      },
      isRevoked: async (signer, index) => leer().revoked?.[signer + '|' + index] ?? false,
    },
    readAnchored: async (signer, hash) => leer().anclados.includes(signer + '|' + hash),
  };
}

/** Installs the simulation in a browser context; `control` sets the first values of window.__vespiSim. */
export async function conCadenaSimulada(contexto, opciones = { conLlaves: true }) {
  await contexto.addInitScript(simulacion, opciones);
}
