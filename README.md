<p align="center">
  <img src="./app/src/app/%28lab%29/arte/faena-al-dia.webp" alt="An operator in a hard hat and orange vest looks over an open-pit mine at daybreak, with a haul truck behind her" width="100%">
</p>

<h1 align="center">Vespi Mining</h1>

<p align="center">
  <b><a href="https://vespi-mining.vercel.app">Live demo</a> · <a href="https://youtu.be/ykpjSqwMOpM">Demo video (2:40)</a> · <a href="./docs/vespi-mining-pitch-deck.pdf">Pitch deck</a> · <a href="https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB">Contract on Stellar Expert</a></b>
</p>

**Prove your mining certification is valid. Show nothing else.** A haul truck operator certified at one mine starts over at the next: the new site needs one answer, whether she may run this machine today, and to give it she hands over her whole file. Her contractor's monthly payment waits until someone has read the files of the whole crew. In Vespi Mining, three people sign each certification with their own passkey, and the operator proves on her own device that it is still valid without showing her name, ID or scores. A contract approves the payment held in the client's escrow once the crew covers the slots the client asked for. It runs on Stellar testnet.

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-GPL_3.0-D7B698?style=for-the-badge&labelColor=07111A" alt="License: GPL 3.0"></a>
  <a href="#proof-on-testnet"><img src="https://img.shields.io/badge/Stellar-testnet-D7B698?style=for-the-badge&labelColor=07111A" alt="Stellar testnet"></a>
  <a href="#check-it-yourself"><img src="https://img.shields.io/badge/app_logic_tests-295_passing-D7B698?style=for-the-badge&labelColor=07111A" alt="Tests"></a>
</p>

---

**It does not judge how well anyone works.** It makes two things checkable: who signed a certification, and whether it is still valid. What a certification is worth stays a decision for people.

> **Try it.** [Live demo](https://vespi-mining.vercel.app) · [Demo video](https://youtu.be/ykpjSqwMOpM) · [Pitch deck](./docs/vespi-mining-pitch-deck.pdf) · [`crew_gate` on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB). Select **Enter the demo**, then choose a role. To switch languages, open settings at the top right. Everything is testnet, with fictional people and companies.
>
> **The three signatures, in order.** As **Operator**, open Training and request an evaluation. As **Instructor**, open that trainee's request and select **Certify**: in the demo that one press accepts the request and marks the evaluation complete. As **Supervisor**, **Validate**. Each step asks for a passkey.
>
> **Then the proof and the payment.** As **Principal** (the client company), open Payments, set the crew slots and create the month. As **Operator**, open Permissions, generate the proof and hand it to the contractor. As **Contractor**, open Crew and send the proofs. As **Principal**, release the payment.

## What exists today, and what it leaves out

| State | What it covers |
|---|---|
| **Works in the demo** | **Three signatures, each from its own passkey smart wallet, anchored on Stellar:** request [`538ce7ef…`](https://stellar.expert/explorer/testnet/tx/538ce7ef28348338760783d2b32ed31a2cd2721363a05c2ef0a9fe0f6e29d346), certify [`f2e2295c…`](https://stellar.expert/explorer/testnet/tx/f2e2295cf40bf42f93a52377950f69873eb0a63d5c7db5bbbd3b6fd529bb5daf), validate [`af203f48…`](https://stellar.expert/explorer/testnet/tx/af203f483f5e1b9762378cc10cb12dd91980a5ca3459fc903021fcd5f7044c89).<br>**A validity proof generated in the browser, checked by the Vespi kernel, then verified and counted on chain:** `submit` [`a9eddb44…`](https://stellar.expert/explorer/testnet/tx/a9eddb4439d91ed775c7636a6be465ae242188074673550bf6e6c54f99e8806a).<br>**The month's payment held in a Trustless Work escrow, approved by `crew_gate` once 3 of 3 slots were covered, released by the client:** fund [`946affcb…`](https://stellar.expert/explorer/testnet/tx/946affcbd0073f3350f72eae5504d873f2158a9ad56385ea6b49ce0a28ae4a49), approve [`68ddc849…`](https://stellar.expert/explorer/testnet/tx/68ddc849fe68aa773c5ab96047d3a7cfb0d9f6d1ee294f102c38b6c27e1aac53), release [`e9f275ed…`](https://stellar.expert/explorer/testnet/tx/e9f275ed48c66517c979f2300ecd9b7a5735b554ffce479e6651ad993282b760).<br>**A revocation signed by the supervisor and recorded on chain:** [`9582739f…`](https://stellar.expert/explorer/testnet/tx/9582739fe2be7d26a46bdd5a6d7b75fa6950a0283a15f5cd49721d9f5977a478). The operator's screen then shows the certificate as revoked.<br>**English and Spanish interface.** |
| **Deployed on testnet** | `receipt_anchor` [`CBIB…7FEZ`](https://stellar.expert/explorer/testnet/contract/CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ) · `crew_gate` [`CBR3…RXDB`](https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB) |
| **Out of scope** | Mainnet and real money · paying workers, bonuses or rankings · judging the quality of anyone's work · a third-party audit of the circuit · institution-owned accounts with several signers |

## Where to read next

| If you are… | Start with |
|---|---|
| A judge or evaluator | [The problem](#the-problem), then the [live demo](https://vespi-mining.vercel.app) and [Proof on testnet](#proof-on-testnet) |
| A developer reproducing the evidence | [Check it yourself](#check-it-yourself) |
| Reading the contracts or the circuit | [How it uses Stellar](#how-it-uses-stellar), [`contracts/`](./contracts/), [`circuits/`](./circuits/) |
| Checking what this does not do | [Limits](#limits) |

## The problem

- **A certification does not travel.** An operator certified to drive a haul truck at one site starts over at the next one. Her certificate lives in a folder at the company that trained her, so the new site asks for the folder: her name, her ID number, her scores, the gaps an instructor wrote down two years ago. The site needs one answer, whether she may operate this equipment today. To give it, she hands over everything.
- **A payment waits on folders.** A contractor that brings a crew to a site gets paid at the end of the month if the crew was certified for the equipment it was hired to run. Proving that means assembling the folders again, for every person and every client, and the payment waits until someone has read them.

## The idea

**The operator carries a proof, and the payment counts proofs.**

```mermaid
sequenceDiagram
    actor Operator
    actor Instructor
    actor Supervisor
    actor Contractor
    actor Client
    participant Stellar
    Operator->>Stellar: Request, signed with her passkey (receipt fingerprint anchored)
    Instructor->>Stellar: Certify, signed with his passkey
    Supervisor->>Stellar: Validate, signed: anchors the receipt and publishes the credential root
    Client->>Stellar: Fund the month in a Trustless Work escrow and open the period
    Operator->>Contractor: Zero-knowledge proof, generated on her own device
    Contractor->>Stellar: Submit the crew's proofs (verified on chain, one slot per credential)
    Stellar-->>Client: Slots covered: the contract approves the milestone
    Client->>Stellar: Release the payment
```

1. **Three signatures.** The operator requests a certification, the instructor certifies it, the supervisor validates it. Each one signs their own step with a passkey, and the fingerprint of each signed step is anchored on Stellar. No name, ID or score goes on chain.
2. **Prove without showing.** From a valid authorization, the operator generates a zero-knowledge proof on her own device. It shows the equipment and that the authorization is valid on the control date. The app lists what is shown and what stays with her before she generates it.
3. **A payment between companies.** The client funds the month in a Trustless Work escrow and sets how many certified people the site needs. Each crew member hands in a proof. Once the crew covers the slots the client asked for, a contract approves the payment and the client releases it. The client sees how many slots are covered and never sees who covers them.
4. **Revoke without erasing.** If a quality review revokes a certification, the supervisor signs the revocation and publishes a new credential root without it. From that root on, a proof of that certification no longer passes. The history of signatures stays intact.

**What is different here.** Zero-knowledge proofs and escrows that release on a proven condition have both been built on Stellar before. Here the condition is a threshold: several different people each prove their own certification, a contract counts them without learning who they are, and only then approves the payment. The credential each of them proves comes out of a process that three people signed.

## How it uses Stellar

| Piece | What it does in the flow |
|---|---|
| **Smart wallets with passkeys** (Smart Account Kit, OpenZeppelin accounts) | Each role signs its step with an account that is a contract controlled by a passkey: the fingerprint or PIN the person already uses on their device. |
| **`receipt_anchor`** (Soroban) | Stores and emits the pair (signer, receipt fingerprint) for every signed step. Anyone can ask it whether a step was signed, without this app. |
| **`crew_gate`** (Soroban, BN254 host functions) | Keeps each issuer's credential root and revocations, verifies Groth16 proofs on chain, counts one slot per credential per period and approves the escrow milestone when the slots are covered. It also answers a read-only `check`: yes or no for a proof against the issuer's current root. |
| **Trustless Work** | Holds the month's payment in a multi-release escrow. `crew_gate` is its approver; the client company releases. |
| **Vespi kernel 0.1.8** | Builds each receipt and checks every proof off chain as well, pinning the verification key by its fingerprint. |

**On chain and off chain**

| On chain | Off chain |
|---|---|
| The fingerprint of each signed step and the account that signed it | Names, ID numbers, scores, gaps, comments |
| Each issuer's credential root and which credentials were revoked | The certificates themselves and their documents |
| Per period: issuer, escrow, equipment, accepted programs, control date, slots, count, used nullifiers | Which person or which certificate covers a slot |
| The escrow and its milestones | Everything an instructor wrote |

If someone always signs with the same account, anyone can see how often that account signs, though not who it belongs to.

## Proof on testnet

Everything below is on Stellar testnet and has no monetary value. The transactions come from one complete run of the live demo against the two contracts listed here, in an automated browser with a simulated passkey authenticator.

| Evidence | Open it |
|---|---|
| `receipt_anchor` contract | [`CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ`](https://stellar.expert/explorer/testnet/contract/CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ) |
| `crew_gate` contract | [`CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB`](https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB) |
| Three steps anchored by passkey wallets | Request [`538ce7ef…`](https://stellar.expert/explorer/testnet/tx/538ce7ef28348338760783d2b32ed31a2cd2721363a05c2ef0a9fe0f6e29d346) · certify [`f2e2295c…`](https://stellar.expert/explorer/testnet/tx/f2e2295cf40bf42f93a52377950f69873eb0a63d5c7db5bbbd3b6fd529bb5daf) · validate, which also publishes the credential root [`af203f48…`](https://stellar.expert/explorer/testnet/tx/af203f483f5e1b9762378cc10cb12dd91980a5ca3459fc903021fcd5f7044c89) |
| The period opened and the month funded | `open_period` [`e28b513d…`](https://stellar.expert/explorer/testnet/tx/e28b513df9ad40a6104e5f30ee65486ab01c35141837fafa747f6d5cc1fdf847) · `fund_escrow` [`946affcb…`](https://stellar.expert/explorer/testnet/tx/946affcbd0073f3350f72eae5504d873f2158a9ad56385ea6b49ce0a28ae4a49) |
| A proof verified on chain and counted (`submit`) | The operator's proof, third of the three slots: [`a9eddb44…`](https://stellar.expert/explorer/testnet/tx/a9eddb4439d91ed775c7636a6be465ae242188074673550bf6e6c54f99e8806a) |
| A milestone approved by the contract, then released | `approve` [`68ddc849…`](https://stellar.expert/explorer/testnet/tx/68ddc849fe68aa773c5ab96047d3a7cfb0d9f6d1ee294f102c38b6c27e1aac53) · `release_funds` [`e9f275ed…`](https://stellar.expert/explorer/testnet/tx/e9f275ed48c66517c979f2300ecd9b7a5735b554ffce479e6651ad993282b760) · [the escrow in the Trustless Work viewer](https://viewer.trustlesswork.com/CDG5QS72WJTZM4YR25Z3IITUJX6VCC474KQRFFE44D4Y73SRIVKXWRAG?network=testnet) |
| A certification revoked on chain (`revoke`) | [`9582739f…`](https://stellar.expert/explorer/testnet/tx/9582739fe2be7d26a46bdd5a6d7b75fa6950a0283a15f5cd49721d9f5977a478) |
| Deployed code | SHA-256 of the deployed wasm: `receipt_anchor` `39cdb9286b80df2ab40d487a01ce3b60aa369edb7234e54a65457fdea9093a1c` · `crew_gate` `d35cfae087284e1d713749f855b3a043e7f8e7b29e0c6b3ce22daa5a4e60bae2`. These are the hashes of the wasm the network serves. |

The contracts were reviewed in three rounds by AI agents that did not write them, and run through [Kuyfi](https://github.com/alex0tico/kuyfi), an automated black-box security tool for Soroban, with `--fail-on low --fail-on-incomplete`, on audit copies of the same wasm: no supported findings on either contract. It flagged as hypotheses the public read functions, which answer anyone by design. Its authorization matrix could not express our 32-byte arguments and left the rejected calls unclassified; the network rejected all of them. Neither the reviews nor the tool is a formal audit.

## Check it yourself

You need **Node 24**. Steps 4 and 5 also need [Circom 2.2.3](https://docs.circom.io/getting-started/installation/), Rust with the `wasm32v1-none` target, and the Stellar CLI.

1. **Clone.** You should be on the `v1.0` tag.

   ```sh
   git clone https://github.com/andresanemic/vespi-mining.git
   cd vespi-mining
   git checkout v1.0
   ```

2. **Check a signature anchored on chain, without the app.** This asks the `receipt_anchor` contract on testnet whether a passkey wallet anchored a receipt fingerprint. It uses only the public RPC.

   ```sh
   npm --prefix scripts/chain ci
   node scripts/chain/verify-anchor.mjs 4e2fa1236588867eb000c2c57beeaac9de2fec1f256aa4b7f8edba9ee78b45e4 CDP3EVLNABAVV76UXMLJKRKVCJ7NCQF3UGIYWZ4J7LDBPOJOTK5GTWCO
   ```

   You should see one line:

   ```json
   {"anchored":true,"signer":"CDP3EVLNABAVV76UXMLJKRKVCJ7NCQF3UGIYWZ4J7LDBPOJOTK5GTWCO","signerKind":"passkey-smart-wallet","txMatches":null}
   ```

   Change one character of the fingerprint and `anchored` becomes `false`. Add the transaction hash `538ce7ef28348338760783d2b32ed31a2cd2721363a05c2ef0a9fe0f6e29d346` as a third argument and `txMatches` becomes `true` while the public RPC still keeps that transaction (about seven days); after that it prints `null`, and `anchored` stays `true`.

3. **Run the app's logic tests.**

   ```sh
   npm --prefix app ci
   npm --prefix app run test:lab
   ```

   You should see `pass 295` and `fail 0`.

4. **Run the circuit's tests, including the tampered witnesses.**

   ```sh
   npm --prefix circuits ci
   npm --prefix circuits test
   ```

   You should see `fail 0`. Without `circom` on the `PATH` this stops at `spawnSync circom ENOENT`.

5. **Run the contracts' tests.**

   ```sh
   cd contracts
   stellar contract build
   cargo test
   ```

   You should see `0 failed`. On Windows, set `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu` first.

The hashes in [Proof on testnet](#proof-on-testnet) are those of the wasm the network serves.

## Run it locally

```sh
npm --prefix app ci
cd app
npm run build
npm start
```

You should see `✓ Compiled successfully`, the routes `/` and `/api/escrow`, and then `✓ Ready`. Open `http://localhost:3000` and select **Enter the demo**.

Run `npm run build` before `npx tsc --noEmit`: the build writes `next-env.d.ts`, and without it the type check reports missing image modules.

The payment step calls Trustless Work through the app's own route, which needs a testnet API key from [Trustless Work](https://docs.trustlesswork.com/). Put it in `app/.env.local`:

```sh
TRUSTLESS_WORK_API_KEY_V2=your-testnet-key
```

Without the key, creating the month stops at "Opening the escrow" (the route answers 502).

## What's next

- **The site entrance.** The same proof opens the turnstile: a guard's page asks `crew_gate` for a yes or a no, with no account and no name.
- **A real crew.** One contractor, one instructor and one site using it with their own people.

## Limits

This is a demo, and these are its edges:

- Testnet, with fictional people and companies. The app runs on a fixed date, 7 December 2026; the network stamps each transaction with the real time.
- `crew_gate`'s read-only `check` answers yes or no for a proof and records nothing, so it does not stop the same proof from being shown twice, and it trusts the issuer it is asked about.
- The Groth16 setup is local, with a single contribution, and the circuit has not been audited by a third party.
- Zero knowledge hides the operator's data. It does not make the issuer honest: whoever publishes the credential root decides what is in it, and a root with few credentials leaves few people to hide among. In the demo there are three.
- One secret per credential: a person holding two credentials for the same equipment could cover two slots.
- The payment is released by hand. The escrow's admin account can change its approver until the escrow is funded.
- The two companies sign with ordinary accounts whose keys live in the browser, and a demo account pays the fees; a production app would use a relayer.
- The server route that talks to Trustless Work has no login: anyone can ask it to build and relay the demo's three fixed transactions (deploy, fund and release of one 100 XLM testnet escrow), and nothing else. Rate limits slow abuse down and do not stop it.
- The app reads and writes the chain through one public RPC. That provider sees the visitor's network address together with the registry position the app asks about and the proof it sends, so it could link a proof to a credential. The proof hides the operator's data from the contractor and from the chain, not from the RPC provider.
- The credential's secret is kept unencrypted in the tab's session storage, next to the demo account keys, until the tab is closed or the tour is restarted. Any script running on the page could read it; a production app would keep it in the device's secure storage.
- The company accounts sign as soon as a button is pressed, with no wallet prompt. Only the three passkey wallets ask for a touch per signature.
- Every wallet belongs to whoever is visiting, not to an institution, and each visit creates new passkeys.
- During two moments of under a second while a wallet is being created, reloading the page creates a second passkey; the first one is left unused.
- The passkey kit stores the passkey's identifier, its public key and the wallet address in the browser. None of them is a secret, and **Restart the tour** deletes them.
- An account that always signs shows how often it signs, though not whose it is.
- Two of the three crew proofs are generated by the demo.
- All five roles run in one browser, so the separation between them is a matter of screens.
- The **Verify** link names a position in an issuer's registry. The contract does not tie that position to a certification.
- A revocation takes effect when the new root is published, not before. A slot already counted is not uncounted if that certification is revoked later.
- The control date is not compared with the network clock.
- The public RPC keeps events for seven days; an anchor can also be read from the contract. The contracts have no admin function.
- Trustless Work's version 2 API is in beta. The demo pays in testnet XLM; a real deployment would use a stablecoin.

## Team

Andrés Peña — journalist and founder of Vespi, community lead at Tellus, the Stellar Chile hub.

Built with AI assistance: the code, tests and documents were written with Claude under the author's direction and review.

## License

GPL-3.0. The circuit includes `circomlib` templates and the web bundle ships `snarkjs`, both GPL-3.0. The Groth16 verifier in `contracts/crew_gate/` is adapted from `stellar/soroban-examples` (Apache-2.0). The Vespi kernel in `app/src/lib/kernel/` is Apache-2.0 and keeps its own `LICENSE` and `NOTICE`. See [`LICENSES.md`](./LICENSES.md).

---

<details>
<summary><b>Leer en español</b></summary>

<a id="espanol"></a>

**Demuestra que tu certificación minera está vigente. No muestres nada más.** Una operadora de camión de extracción certificada en una faena parte de cero en la siguiente: la faena nueva necesita una sola respuesta, si puede operar hoy este equipo, y para darla ella entrega su carpeta completa. El pago mensual de su contratista espera hasta que alguien haya leído las carpetas de toda la dotación. En Vespi Minería, tres personas firman cada certificación con su propia passkey, y la operadora demuestra en su propio dispositivo que sigue vigente sin mostrar su nombre, su RUT ni sus notas. Un contrato aprueba el pago retenido en el escrow de la mandante cuando la dotación cubre los cupos que la mandante pidió. Corre en la testnet de Stellar.

**No juzga qué tan bien trabaja nadie.** Deja dos cosas comprobables: quién firmó una certificación y si sigue vigente. Cuánto vale una certificación sigue siendo una decisión de personas.

> **Pruébala.** [Demo en vivo](https://vespi-mining.vercel.app) · [Video de la demo](https://youtu.be/ykpjSqwMOpM) · [Pitch deck](./docs/vespi-mining-pitch-deck.pdf) · [`crew_gate` en Stellar Expert](https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB). Elige **Entrar a la demo** y después un rol. Para cambiar de idioma, abre los ajustes arriba a la derecha. Todo es testnet, con personas y empresas ficticias.
>
> **Las tres firmas, en orden.** Como **Operador**, abre Instrucción y pide una evaluación. Como **Instructor**, abre el pedido de esa persona y elige **Certificar**: en la demo ese toque acepta la solicitud y deja la evaluación completa. Como **Jefatura**, **Validar**. Cada paso pide una passkey.
>
> **Después la prueba y el pago.** Como **Mandante**, abre Pagos, define los cupos de la dotación y crea el mes. Como **Operador**, abre Autorizaciones, genera la prueba y entrégala a la contratista. Como **Contratista**, abre Dotación y envía las pruebas. Como **Mandante**, libera el pago.

## Qué existe hoy y qué deja fuera

| Estado | Qué cubre |
|---|---|
| **Funciona en la demo** | **Tres firmas, cada una desde su propia smart wallet con passkey, ancladas en Stellar:** pedir [`538ce7ef…`](https://stellar.expert/explorer/testnet/tx/538ce7ef28348338760783d2b32ed31a2cd2721363a05c2ef0a9fe0f6e29d346), certificar [`f2e2295c…`](https://stellar.expert/explorer/testnet/tx/f2e2295cf40bf42f93a52377950f69873eb0a63d5c7db5bbbd3b6fd529bb5daf), validar [`af203f48…`](https://stellar.expert/explorer/testnet/tx/af203f483f5e1b9762378cc10cb12dd91980a5ca3459fc903021fcd5f7044c89).<br>**Una prueba de vigencia generada en el navegador, revisada por el kernel de Vespi, y luego verificada y contada en la cadena:** `submit` [`a9eddb44…`](https://stellar.expert/explorer/testnet/tx/a9eddb4439d91ed775c7636a6be465ae242188074673550bf6e6c54f99e8806a).<br>**El pago del mes retenido en un escrow de Trustless Work, aprobado por `crew_gate` cuando se cubrieron 3 de 3 cupos y liberado por la mandante:** fondeo [`946affcb…`](https://stellar.expert/explorer/testnet/tx/946affcbd0073f3350f72eae5504d873f2158a9ad56385ea6b49ce0a28ae4a49), aprobación [`68ddc849…`](https://stellar.expert/explorer/testnet/tx/68ddc849fe68aa773c5ab96047d3a7cfb0d9f6d1ee294f102c38b6c27e1aac53), liberación [`e9f275ed…`](https://stellar.expert/explorer/testnet/tx/e9f275ed48c66517c979f2300ecd9b7a5735b554ffce479e6651ad993282b760).<br>**Una anulación firmada por la jefatura y registrada en la cadena:** [`9582739f…`](https://stellar.expert/explorer/testnet/tx/9582739fe2be7d26a46bdd5a6d7b75fa6950a0283a15f5cd49721d9f5977a478). La pantalla de la operadora muestra después el certificado como anulado.<br>**Interfaz en inglés y en español.** |
| **Desplegado en testnet** | `receipt_anchor` [`CBIB…7FEZ`](https://stellar.expert/explorer/testnet/contract/CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ) · `crew_gate` [`CBR3…RXDB`](https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB) |
| **Fuera de alcance** | Mainnet y dinero real · pagar a trabajadores, bonos o rankings · juzgar la calidad del trabajo de nadie · una auditoría del circuito hecha por un tercero · cuentas de instituciones con varios firmantes |

## Dónde seguir leyendo

| Si eres… | Parte por |
|---|---|
| Jurado o evaluador | [El problema](#el-problema), después la [demo en vivo](https://vespi-mining.vercel.app) y [Prueba en testnet](#prueba-en-testnet) |
| Desarrollador que reproduce la evidencia | [Compruébalo tú](#compruébalo-tú) |
| Alguien que lee los contratos o el circuito | [Cómo usa Stellar](#cómo-usa-stellar), [`contracts/`](./contracts/), [`circuits/`](./circuits/) |
| Alguien que revisa lo que esto no hace | [Límites](#límites) |

## El problema

- **Una certificación no viaja.** Una operadora certificada para manejar un camión de extracción en una faena parte de cero en la siguiente. Su certificado vive en una carpeta de la empresa que la capacitó, así que la faena nueva pide la carpeta: su nombre, su RUT, sus notas, las brechas que un instructor anotó hace dos años. La faena necesita una sola respuesta, si puede operar hoy este equipo. Para darla, ella entrega todo.
- **Un pago espera carpetas.** A una contratista que lleva una dotación a una faena se le paga a fin de mes si esa dotación estaba certificada para el equipo que fue contratada a operar. Demostrarlo significa armar otra vez las carpetas, por cada persona y por cada mandante, y el pago espera hasta que alguien las haya leído.

## La idea

**La operadora lleva una prueba, y el pago cuenta pruebas.**

```mermaid
sequenceDiagram
    actor Operadora
    actor Instructor
    actor Jefatura
    actor Contratista
    actor Mandante
    participant Stellar
    Operadora->>Stellar: Pide, firmado con su passkey (se ancla la huella del recibo)
    Instructor->>Stellar: Certifica, firmado con su passkey
    Jefatura->>Stellar: Valida, firmado: ancla el recibo y publica la raíz de credenciales
    Mandante->>Stellar: Fondea el mes en un escrow de Trustless Work y abre el período
    Operadora->>Contratista: Prueba de conocimiento cero, generada en su propio dispositivo
    Contratista->>Stellar: Envía las pruebas de la dotación (verificadas en la cadena, un cupo por credencial)
    Stellar-->>Mandante: Cupos cubiertos: el contrato aprueba el hito
    Mandante->>Stellar: Libera el pago
```

1. **Tres firmas.** La operadora pide una certificación, el instructor la certifica y la jefatura la valida. Cada persona firma su propio paso con una passkey, y la huella de cada paso firmado queda anclada en Stellar. Ningún nombre, RUT ni nota va a la cadena.
2. **Probar sin mostrar.** A partir de una autorización vigente, la operadora genera una prueba de conocimiento cero en su propio dispositivo. La prueba muestra el equipo y que la autorización está vigente en la fecha de control. Antes de generarla, la app enumera lo que se muestra y lo que se queda con ella.
3. **Un pago entre empresas.** La mandante fondea el mes en un escrow de Trustless Work y fija cuántas personas certificadas necesita la faena. Cada integrante de la dotación entrega una prueba. Cuando la dotación cubre los cupos que la mandante pidió, un contrato aprueba el pago y la mandante lo libera. La mandante ve cuántos cupos están cubiertos y nunca ve quién los cubre.
4. **Anular sin borrar.** Si una revisión de calidad anula una certificación, la jefatura firma la anulación y publica una raíz de credenciales nueva sin ella. Desde esa raíz, una prueba de esa certificación deja de pasar. El historial de firmas queda intacto.

**Qué es distinto aquí.** En Stellar ya se han construido pruebas de conocimiento cero y también escrows que liberan cuando se prueba una condición. Aquí la condición es un umbral: varias personas distintas prueban cada una su propia certificación, un contrato las cuenta sin saber quiénes son, y solo entonces aprueba el pago. La credencial que cada una prueba sale de un proceso que firmaron tres personas.

## Cómo usa Stellar

| Pieza | Qué hace en el flujo |
|---|---|
| **Smart wallets con passkeys** (Smart Account Kit, cuentas de OpenZeppelin) | Cada rol firma su paso con una cuenta que es un contrato controlado por una passkey: la huella o el PIN que la persona ya usa en su dispositivo. |
| **`receipt_anchor`** (Soroban) | Guarda y emite el par (firmante, huella del recibo) de cada paso firmado. Cualquiera puede preguntarle si un paso fue firmado, sin esta app. |
| **`crew_gate`** (Soroban, funciones BN254 del host) | Guarda la raíz de credenciales y las anulaciones de cada emisor, verifica pruebas Groth16 en la cadena, cuenta un cupo por credencial por período y aprueba el hito del escrow cuando los cupos están cubiertos. También responde un `check` de solo lectura: sí o no para una prueba contra la raíz vigente del emisor. |
| **Trustless Work** | Retiene el pago del mes en un escrow de liberación múltiple. `crew_gate` es su aprobador; la empresa mandante libera. |
| **Kernel de Vespi 0.1.8** | Arma cada recibo y revisa también cada prueba fuera de la cadena, fijando la clave de verificación por su huella. |

**En la cadena y fuera de la cadena**

| En la cadena | Fuera de la cadena |
|---|---|
| La huella de cada paso firmado y la cuenta que lo firmó | Nombres, RUT, notas, brechas, comentarios |
| La raíz de credenciales de cada emisor y qué credenciales fueron anuladas | Los certificados mismos y sus documentos |
| Por período: emisor, escrow, equipo, programas aceptados, fecha de control, cupos, conteo, nullifiers usados | Qué persona o qué certificado cubre un cupo |
| El escrow y sus hitos | Todo lo que escribió un instructor |

Si alguien firma siempre con la misma cuenta, cualquiera puede ver cada cuánto firma esa cuenta, aunque no de quién es.

## Prueba en testnet

Todo lo que sigue está en la testnet de Stellar y no tiene valor monetario. Las transacciones salen de un recorrido completo de la demo en vivo contra los dos contratos listados aquí, en un navegador automatizado con un autenticador de passkey simulado.

| Evidencia | Ábrela |
|---|---|
| Contrato `receipt_anchor` | [`CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ`](https://stellar.expert/explorer/testnet/contract/CBIBNYYEU6ROEE26QQ53LNZKHSSGRB52B7P47YTRFCWRCHI63LXS7FEZ) |
| Contrato `crew_gate` | [`CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB`](https://stellar.expert/explorer/testnet/contract/CBR3TZXWIEKQFXLWUIIREUKATWKQCNNM7KQ4UUIWAGQE2M3NJQQ7RXDB) |
| Tres pasos anclados por wallets con passkey | Pedir [`538ce7ef…`](https://stellar.expert/explorer/testnet/tx/538ce7ef28348338760783d2b32ed31a2cd2721363a05c2ef0a9fe0f6e29d346) · certificar [`f2e2295c…`](https://stellar.expert/explorer/testnet/tx/f2e2295cf40bf42f93a52377950f69873eb0a63d5c7db5bbbd3b6fd529bb5daf) · validar, que además publica la raíz de credenciales [`af203f48…`](https://stellar.expert/explorer/testnet/tx/af203f483f5e1b9762378cc10cb12dd91980a5ca3459fc903021fcd5f7044c89) |
| El período abierto y el mes fondeado | `open_period` [`e28b513d…`](https://stellar.expert/explorer/testnet/tx/e28b513df9ad40a6104e5f30ee65486ab01c35141837fafa747f6d5cc1fdf847) · `fund_escrow` [`946affcb…`](https://stellar.expert/explorer/testnet/tx/946affcbd0073f3350f72eae5504d873f2158a9ad56385ea6b49ce0a28ae4a49) |
| Una prueba verificada en la cadena y contada (`submit`) | La prueba de la operadora, tercero de los tres cupos: [`a9eddb44…`](https://stellar.expert/explorer/testnet/tx/a9eddb4439d91ed775c7636a6be465ae242188074673550bf6e6c54f99e8806a) |
| Un hito aprobado por el contrato y después liberado | `approve` [`68ddc849…`](https://stellar.expert/explorer/testnet/tx/68ddc849fe68aa773c5ab96047d3a7cfb0d9f6d1ee294f102c38b6c27e1aac53) · `release_funds` [`e9f275ed…`](https://stellar.expert/explorer/testnet/tx/e9f275ed48c66517c979f2300ecd9b7a5735b554ffce479e6651ad993282b760) · [el escrow en el visor de Trustless Work](https://viewer.trustlesswork.com/CDG5QS72WJTZM4YR25Z3IITUJX6VCC474KQRFFE44D4Y73SRIVKXWRAG?network=testnet) |
| Una certificación anulada en la cadena (`revoke`) | [`9582739f…`](https://stellar.expert/explorer/testnet/tx/9582739fe2be7d26a46bdd5a6d7b75fa6950a0283a15f5cd49721d9f5977a478) |
| Código desplegado | SHA-256 del wasm desplegado: `receipt_anchor` `39cdb9286b80df2ab40d487a01ce3b60aa369edb7234e54a65457fdea9093a1c` · `crew_gate` `d35cfae087284e1d713749f855b3a043e7f8e7b29e0c6b3ce22daa5a4e60bae2`. Son las huellas del wasm que sirve la red. |

Los contratos fueron revisados en tres rondas por agentes de IA que no los escribieron, y pasaron por [Kuyfi](https://github.com/alex0tico/kuyfi), una herramienta automática de seguridad de caja negra para Soroban, con `--fail-on low --fail-on-incomplete`, sobre copias de auditoría del mismo wasm: ningún hallazgo sustentado en ninguno de los dos contratos. La herramienta marcó como hipótesis las funciones públicas de lectura, que responden a cualquiera por diseño. Su matriz de autorización no pudo expresar nuestros argumentos de 32 bytes y dejó sin clasificar las llamadas rechazadas; la red las rechazó todas. Ni las revisiones ni la herramienta son una auditoría formal.

## Compruébalo tú

Necesitas **Node 24**. Los pasos 4 y 5 piden además [Circom 2.2.3](https://docs.circom.io/getting-started/installation/), Rust con el destino `wasm32v1-none` y la CLI de Stellar.

1. **Clona.** Deberías quedar en la etiqueta `v1.0`.

   ```sh
   git clone https://github.com/andresanemic/vespi-mining.git
   cd vespi-mining
   git checkout v1.0
   ```

2. **Comprueba una firma anclada en la cadena, sin la app.** Le pregunta al contrato `receipt_anchor` en testnet si una wallet de passkey ancló la huella de un recibo. Usa solo el RPC público.

   ```sh
   npm --prefix scripts/chain ci
   node scripts/chain/verify-anchor.mjs 4e2fa1236588867eb000c2c57beeaac9de2fec1f256aa4b7f8edba9ee78b45e4 CDP3EVLNABAVV76UXMLJKRKVCJ7NCQF3UGIYWZ4J7LDBPOJOTK5GTWCO
   ```

   Deberías ver una línea:

   ```json
   {"anchored":true,"signer":"CDP3EVLNABAVV76UXMLJKRKVCJ7NCQF3UGIYWZ4J7LDBPOJOTK5GTWCO","signerKind":"passkey-smart-wallet","txMatches":null}
   ```

   Cambia un carácter de la huella y `anchored` pasa a `false`. Agrega el hash de la transacción `538ce7ef28348338760783d2b32ed31a2cd2721363a05c2ef0a9fe0f6e29d346` como tercer argumento y `txMatches` pasa a `true` mientras el RPC público conserve esa transacción (unos siete días); después imprime `null`, y `anchored` sigue en `true`.

3. **Corre las pruebas de lógica de la app.**

   ```sh
   npm --prefix app ci
   npm --prefix app run test:lab
   ```

   Deberías ver `pass 295` y `fail 0`.

4. **Corre las pruebas del circuito, incluidos los testigos manipulados.**

   ```sh
   npm --prefix circuits ci
   npm --prefix circuits test
   ```

   Deberías ver `fail 0`. Sin `circom` en el `PATH` se detiene en `spawnSync circom ENOENT`.

5. **Corre las pruebas de los contratos.**

   ```sh
   cd contracts
   stellar contract build
   cargo test
   ```

   Deberías ver `0 failed`. En Windows, define antes `RUSTUP_TOOLCHAIN=stable-x86_64-pc-windows-gnu`.

Las huellas de [Prueba en testnet](#prueba-en-testnet) son las del wasm que sirve la red.

## Córrela en local

```sh
npm --prefix app ci
cd app
npm run build
npm start
```

Deberías ver `✓ Compiled successfully`, las rutas `/` y `/api/escrow`, y después `✓ Ready`. Abre `http://localhost:3000` y elige **Entrar a la demo**.

Corre `npm run build` antes de `npx tsc --noEmit`: la compilación escribe `next-env.d.ts`, y sin él la revisión de tipos reporta módulos de imagen faltantes.

El paso del pago llama a Trustless Work por la ruta de la propia app, que necesita una clave de API de testnet de [Trustless Work](https://docs.trustlesswork.com/). Ponla en `app/.env.local`:

```sh
TRUSTLESS_WORK_API_KEY_V2=tu-clave-de-testnet
```

Sin la clave, crear el mes se detiene en «Opening the escrow» (la ruta responde 502).

## Lo que sigue

- **La entrada de la faena.** La misma prueba abre el torniquete: la página del guardia le pide a `crew_gate` un sí o un no, sin cuenta y sin nombre.
- **Una dotación real.** Una contratista, un instructor y una faena usándolo con su propia gente.

## Límites

Esto es una demo, y estos son sus bordes:

- Testnet, con personas y empresas ficticias. La app corre en una fecha fija, el 7 de diciembre de 2026; la red sella cada transacción con la hora real.
- El `check` de solo lectura de `crew_gate` responde sí o no para una prueba y no registra nada, así que no impide mostrar dos veces la misma prueba, y confía en el emisor por el que se le pregunta.
- La configuración de Groth16 es local, con un solo aporte, y el circuito no ha sido auditado por un tercero.
- El conocimiento cero oculta los datos de la operadora. No hace honesto al emisor: quien publica la raíz de credenciales decide qué hay en ella, y una raíz con pocas credenciales deja poca gente entre la cual esconderse. En la demo son tres.
- Un secreto por credencial: una persona con dos credenciales para el mismo equipo podría cubrir dos cupos.
- El pago se libera a mano. La cuenta de administración del escrow puede cambiar su aprobador hasta que el escrow esté fondeado.
- Las dos empresas firman con cuentas comunes cuyas llaves viven en el navegador, y una cuenta de demostración paga las comisiones; una app en producción usaría un relayer.
- La ruta del servidor que habla con Trustless Work no pide inicio de sesión: cualquiera puede pedirle que arme y reenvíe las tres transacciones fijas de la demo (crear, fondear y liberar un escrow de 100 XLM de testnet), y nada más. Los límites de ritmo frenan el abuso, no lo impiden.
- La app lee y escribe en la cadena por un solo RPC público. Ese proveedor ve la dirección de red de quien visita junto con la posición del registro que la app consulta y la prueba que envía, así que podría unir una prueba con una credencial. La prueba le oculta los datos de la operadora a la contratista y a la cadena, no al proveedor del RPC.
- El secreto de la credencial queda sin cifrar en el almacenamiento de sesión de la pestaña, junto a las llaves de las cuentas de demostración, hasta que se cierra la pestaña o se reinicia el recorrido. Cualquier script que corra en la página podría leerlo; una app en producción lo guardaría en el almacenamiento seguro del dispositivo.
- Las cuentas de las empresas firman apenas se aprieta un botón, sin aviso de billetera. Solo las tres wallets de passkey piden un toque por firma.
- Cada wallet es de quien visita, no de una institución, y cada visita crea passkeys nuevas.
- En dos instantes de menos de un segundo durante la creación de una wallet, recargar la página crea una segunda passkey; la primera queda sin uso.
- El kit de passkeys guarda en el navegador el identificador de la passkey, su clave pública y la dirección de la wallet. Ninguno es un secreto, y **Reiniciar recorrido** los borra.
- Una cuenta que firma siempre muestra cada cuánto firma, aunque no de quién es.
- Dos de las tres pruebas de la dotación las genera la demo.
- Los cinco roles corren en un mismo navegador, así que la separación entre ellos es cosa de pantallas.
- El enlace de **Verificar** nombra una posición del registro de un emisor. El contrato no ata esa posición a una certificación.
- Una anulación vale desde que la raíz nueva queda publicada, no antes. Un cupo ya contado no se descuenta si esa certificación se anula después.
- La fecha de control no se compara con el reloj de la red.
- El RPC público guarda los eventos por siete días; un anclaje también se puede leer desde el contrato. Los contratos no tienen función de administración.
- La API versión 2 de Trustless Work está en beta. La demo paga en XLM de testnet; un despliegue real usaría una stablecoin.

## Equipo

Andrés Peña — periodista y fundador de Vespi, líder de comunidad en Tellus, el hub de Stellar Chile.

Hecho con asistencia de IA: el código, las pruebas y los documentos se escribieron con Claude bajo la dirección y la revisión del autor.

## Licencia

GPL-3.0. El circuito incluye plantillas de `circomlib` y el paquete web distribuye `snarkjs`, ambos GPL-3.0. El verificador Groth16 de `contracts/crew_gate/` está adaptado de `stellar/soroban-examples` (Apache-2.0). El kernel de Vespi en `app/src/lib/kernel/` es Apache-2.0 y conserva sus propios `LICENSE` y `NOTICE`. Ver [`LICENSES.md`](./LICENSES.md).

</details>
