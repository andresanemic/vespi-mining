# Contracts

Two Soroban contracts (soroban-sdk 29.0.1, target `wasm32v1-none`).

- `receipt_anchor`: `anchor(signer, receipt_hash)` requires the signer's authorization, stores the pair `(signer, receipt_hash)` and emits `("anchor", signer) -> receipt_hash`; `anchored(signer, receipt_hash)` says whether that signer anchored that hash. Each pair anchors once; anchoring someone else's hash under another address does not block its signer.
- `crew_gate`: the credential registry (one root per issuer, a revocation bit per leaf), the Groth16 verifier for the `Vigencia(10)` circuit, the monthly crew periods that approve a Trustless Work milestone (a period's id is the 32-byte `sha256(escrow address as 56 ASCII chars || milestone as u32 big-endian)`; its payment context is `sha256(crew_gate address || "period" || those 32 bytes)` with the top byte zeroed), and the read-only gate check. The verification key and the `receipt_anchor` address are fixed by `__constructor`.

Every persistent entry, the instances and the code are kept alive for 1,000,000 ledgers.

## Test

```sh
stellar contract build   # the tests load both built wasm files
cargo test
```

`crew_gate` tests read the shared circuit vectors from `../app/src/lib/chain/vectors/vigencia.json` and two more proof sets from `crew_gate/testdata/` (written by `../circuits/scripts/second-set.mjs` and `third-set.mjs`), load `receipt_anchor` from its built wasm and read `crew_gate`'s interface from its built wasm; they refuse a wasm older than its sources. On Windows, build with the GNU toolchain (`RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu`).
