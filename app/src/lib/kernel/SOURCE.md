# Vendored Vespi kernel 0.1.8

These four files are a pinned copy of the Vespi kernel, version 0.1.8, from `github.com/andresanemic/vespi`, commit `77bceb0`, directory `src/`. The app does not modify them: anything this project learns about the kernel is proposed upstream.

| File | Copied with | SHA-256 of the copied bytes |
|---|---|---|
| `receipt.js` | `git show 77bceb0:src/receipt.js` | `0a443b45967efdf23a6ddaa3abd00361acc87b59297bae94e929b99abe11d69a` |
| `zk.js` | `git show 77bceb0:src/zk.js` | `e7885a6ceafe8665212323456b17fd5fac61c1907e361d17da31b56a051b9820` |
| `context.js` | `git show 77bceb0:src/context.js` | `8bfd3ca4ceccb57291c34363e7a847147a291fe677bf64c34a543d6ecbcb3e8f` |
| `time.js` | `git show 77bceb0:src/time.js` | `3ed3565a3843b62341e61a2de405eab77b8218a37ac4ef1b41d49f4a4718502d` |

Each file opens with three comment lines that say where it comes from; the digest covers everything after them. `kernel.test.ts` recomputes each digest and compares it with the values above, which were taken from the kernel repository and not from the copy. `receipt.js` at the kernel's current tip is different, so a copy taken from the tip fails that test.

`receipt.js` requires `context.js`, `time.js` and `zk.js`, which is why all four are here. `zk-bn254-reference.js` is not vendored: it is experimental, and the proof backend is injected into `createZkVerifier` instead.

`.gitattributes` keeps these files with LF line endings on every checkout, so the digests hold on Windows too.

## License

The kernel is licensed under the Apache License, Version 2.0. Its upstream `LICENSE` and `NOTICE` files, from the same commit `77bceb0`, are copied verbatim next to this file. `kernel.test.ts` compares them with their digests at that commit (`LICENSE` `73ba74dfaa520b49a401b5d21459a8523a146f3b7518a833eea5efa85130bf68`, `NOTICE` `d99368a86475d17dd3a518b3153a8d3b63e20c805974874bfc6439e992aa910f`), and `.gitattributes` keeps them with LF line endings too.
