# Validity circuit

`vigencia.circom` proves that a worker holds a current authorization for a piece of equipment without revealing which credential it is, who holds it, or anything else about them. Groth16 on BN254, Circom 2.2.3, snarkjs 0.8.0, circomlib 2.0.5.

## What a proof says

For the public values `root, equipo, mascara, fechaControl, contexto, nullifier` (in this order), the prover knows a credential such that:

- its leaf is in the Poseidon Merkle tree (depth 10) whose root is `root`;
- it is for equipment `equipo`;
- its program is accepted: bit `programa` of `mascara` (least significant first) is 1;
- `vigenteDesde <= fechaControl <= vigenteHasta` (dates as `YYYYMMDD` integers);
- `nullifier = Poseidon(secreto, contexto)`.

The credential's leaf is `Poseidon(commitment, equipo, programa, vigenteDesde, vigenteHasta, hashRecibo, sal)` with `commitment = Poseidon(secreto)`. The issuer builds the tree from commitments, so it never learns the secret and cannot link a nullifier to a person. A revoked credential's leaf becomes 0 and keeps its index, so the new root no longer accepts its proofs.

Private inputs: `secreto, programa, vigenteDesde, vigenteHasta, hashRecibo, sal, siblings[10], pathBits[10]`. `pathBits[i]` is bit `i` of the leaf index: 1 means the node at level `i` is a right child.

Equipment: 1 CAEX serie E, 2 loading shovel, 3 service truck, 4 drill. Programs: 0 Inicia, 1 Puedo, 2 Más, 3 Avanza.

`contexto` binds a proof to one use. For a payment period it is `sha256(crew_gate address as 56 ASCII chars || "period" || period id as u64 big-endian)`, where crew_gate derives the period id from the escrow and its milestone (the first 8 bytes, big-endian, of `sha256(escrow address as 56 ASCII chars || milestone as u32 big-endian)`); for a gate, `sha256(address || "gate" || gate id || date as u32 big-endian)`; in both cases with the most significant byte set to zero. The contract computes it; the app reads it from there before proving.

## Layout

| Path | What it is |
|---|---|
| `vigencia.circom` | The circuit. Lines tagged `// @check` are its final assertions. |
| `scripts/build.mjs` | Compiles the circuit, its two "lax" twins (the same file with the `@check` lines blanked, and with only the boolean constraint on the path bits blanked) and a Poseidon helper. |
| `scripts/setup.mjs` | Local trusted setup: powers of tau 2^13, one phase-1 and one phase-2 contribution, checked with `zkey verify`. |
| `scripts/vectors.mjs` | Writes the shared vectors to `app/src/lib/chain/vectors/vigencia.json`. |
| `scripts/formats.mjs` | snarkjs proof and key to the byte layout of the Soroban BN254 verifier. |
| `keys/verification_key.json`, `keys/vk.sha256` | The verification key and the SHA-256 of that file. |
| `../app/public/zk/` | `vigencia.wasm` and `vigencia_final.zkey`, served to the browser that generates the proof. |

## Run it

```sh
npm install
npm test          # compiles, then runs test/*.test.mjs
npm run setup     # only when the circuit changes: new keys and served artifacts
npm run vectors   # only after setup: new shared vectors
```

`circom` must be on the `PATH`, in `~/.local/bin`, or named by the `CIRCOM` environment variable.

## How the tests catch a missing constraint

A circuit can compute the right answer for an honest prover and still accept a dishonest one, when a value is computed but never constrained. Checking that the honest witness generator refuses bad inputs does not catch that. So `test/tamper.test.mjs` plays the dishonest prover: for each broken condition (a leaf outside the tree, another equipment, a program outside the mask, a control date after or before the validity window, someone else's secret, a nullifier from elsewhere) it computes a fully consistent witness with the lax build, maps it by signal name onto the real circuit and asks `snarkjs wtns check` whether the real constraints accept it. They must not. A control case checks that the honest witness, taken through the same path, does pass. Out-of-range `programa`, `mascara` and dates are checked by editing an honest witness. A last case forges membership with a non-boolean path bit (computed with the second lax twin) and checks that only the boolean constraint on `pathBits` stops it. The `--inspect` test reads stdout and stderr, and a control circuit with a known warning (`test/fixtures/warns.circom`) shows that the check can fail.

## Limits

- The setup is local and single-party. Whoever ran it could forge proofs. Not for production.
- The circuit has not been audited.
- The issuer decides which leaves go into the tree: zero knowledge hides the credential but does not make the issuer honest, and a tree with few leaves shrinks the group a prover hides in.
- One secret per credential: a person with two credentials for the same equipment could fill two slots.
- The vectors use fixed test values. They are not secrets of any demo visit.

circomlib is GPL-3.0; the circuit includes its templates.
