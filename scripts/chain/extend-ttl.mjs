// Extends a contract's instance and its code to 1,000,000 ledgers (about 58 days), testnet only.
// Usage: node extend-ttl.mjs <stellar config dir> <source identity> <contract id> [<contract id> ...]
import { pathToFileURL } from 'node:url';
import { TTL } from './lib.mjs';
import { cli } from './tw.mjs';

/** Extends instance and code; returns the instance's and the code's live-until ledgers afterwards. */
export function extendContract(configDir, source, id) {
  const sc = cli(configDir);
  const base = ['--source-account', source, '--network', 'testnet', '--ledgers-to-extend', String(TTL)];
  // Without keys the CLI extends the instance; the code is extended through its wasm hash.
  sc.run(['contract', 'extend', '--id', id, ...base]);
  const instance = JSON.parse(sc.run(['ledger', 'entry', 'fetch', 'contract-data', '--contract', id, '--instance', '--network', 'testnet', '--output', 'json']));
  const entry = instance.entries[0];
  const wasmHash = entry.val.contract_data.val.contract_instance.executable.wasm;
  sc.run(['contract', 'extend', '--wasm-hash', wasmHash, ...base]);
  const code = JSON.parse(sc.run(['ledger', 'entry', 'fetch', 'contract-code', '--wasm-hash', wasmHash, '--network', 'testnet', '--output', 'json']));
  return {
    id,
    wasmHash,
    latestLedger: code.latestLedger,
    instanceLiveUntil: entry.liveUntilLedgerSeq,
    codeLiveUntil: code.entries[0].liveUntilLedgerSeq,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [configDir, source, ...ids] = process.argv.slice(2);
  if (!configDir || !source || ids.length === 0) {
    console.error('usage: node extend-ttl.mjs <config dir> <source identity> <contract id> [...]');
    process.exit(2);
  }
  for (const id of ids) console.log(JSON.stringify(extendContract(configDir, source, id)));
}
