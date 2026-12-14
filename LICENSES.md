# Licensing

Vespi Mining is free software, released under the GNU General Public License, version 3 (see [`LICENSE`](LICENSE)).

## Why GPL-3.0

The zero-knowledge part of this project is built with tools that are themselves GPL-3.0:

- [`circomlib`](https://github.com/iden3/circomlib): the validity circuit includes its Poseidon, bit-decomposition and multiplexer templates.
- [`snarkjs`](https://github.com/iden3/snarkjs) and `ffjavascript`: they generate the proof in the browser and are part of the web bundle.

A work that includes GPL-3.0 code is distributed under GPL-3.0, so the whole repository is.

## Parts that come with their own license

- `app/src/lib/kernel/`: a pinned, unmodified copy of the Vespi kernel, licensed under Apache-2.0. Its upstream `LICENSE` and `NOTICE` files sit next to it. Apache-2.0 code can be included in a GPL-3.0 work.
- `contracts/crew_gate/`: the Groth16 verification code is adapted from the BN254 `groth16_verifier` example of [`stellar/soroban-examples`](https://github.com/stellar/soroban-examples), licensed under Apache-2.0.
- Every other dependency keeps its own license; see each package.
