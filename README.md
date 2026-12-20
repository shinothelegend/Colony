<p align="center"><img src="docs/images/logo.png" alt="Colony logo: a tree whose leaves are hive cells" width="140"></p>

<h1 align="center">Colony</h1>

<p align="center"><b>A neobank core in one Soroban contract.</b><br>
Every customer is a member number on a single contract, with their own CAP-84 <code>W…</code> deposit address.<br>
Signing up deploys nothing, needs no seed phrase, and costs the customer no fees.</p>

<p align="center">
  <a href="https://stellar.expert/explorer/testnet/contract/CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH"><img alt="Contract on testnet" src="https://img.shields.io/badge/contract-CBKAPBDF…DPOTUH-1f6b43"></a>
  <img alt="Protocol 30" src="https://img.shields.io/badge/Stellar-Protocol%2030%20testnet-2f7f3d">
  <img alt="soroban-sdk 30" src="https://img.shields.io/badge/soroban--sdk-30.0-4b984a">
  <img alt="Tests" src="https://img.shields.io/badge/contract%20tests-58%20passing-78bd61">
</p>

<p align="center">
  <a href="https://colony-tan.vercel.app"><b>🌳 Open the live app</b></a> ·
  <a href="https://youtu.be/O6xQ-elXm8w"><b>▶ Demo video</b></a> ·
  <a href="#simple">Simple</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#the-contract">The contract</a> ·
  <a href="#verify-it-on-chain">Verify on-chain</a> ·
  <a href="#how-to-run">How to run</a> ·
  <a href="docs/deploy.md">Deploy</a>
</p>

<p align="center"><img src="docs/images/hero.jpg" alt="Colony landing page: two trees frame the Colony wordmark over a forest, with live member count" width="100%"></p>

Built for **Stellar Hacks: Full Orbit**. It answers the "one contract, a million deposit addresses" prompt and takes
it further: not only deposit addresses, but the whole account product (balances, budgets, salaries, family accounts,
sponsored fees, passkey sign-in) on that one contract.

**🌳 [Try it live](https://colony-tan.vercel.app)** on testnet: join with a passkey, or a demo key if your device has none. Free, nothing to install.

**▶ [Watch the 6-minute demo](https://youtu.be/O6xQ-elXm8w)**, recorded live on testnet: a passkey signup, a send, an
envelope cap enforced on-chain, a payment to a `W…` address from outside, a salary stream, and the hive.

## Simple

**Colony is a bank that lives inside one program on the Stellar blockchain.**

- **One building, many customers.** Most crypto apps give every user a separate account on the blockchain, and each
  one costs money to create and keep. Colony is one bank building with one vault. When you join you don't get a new
  vault, you get a customer number, like #5017. A million customers is still one building.
- **Your own address, like a bank account number.** Your customer number comes with its own address. Anyone can send
  money to it from any Stellar wallet: it lands in the shared vault, written down under your number.
- **No recovery phrase, no fees.** You sign up with your phone's fingerprint or face unlock (a passkey). There are no
  12 secret words to write down. Every action costs the network a tiny fee, and Colony pays it for you.
- **What you can do:** keep a balance, send money to any member with a note, set money aside in envelopes with a
  monthly limit ("Groceries: 40 a month"), pay someone a salary that grows every second, and let a family member be
  your guardian.
- **Everything is checkable.** The bank's rules are code on the blockchain, so anyone can look up every member,
  balance and payment on a public explorer.
- **It's a test.** It runs on Stellar's test network, where the money isn't real. 5,000 of the members were created
  by a script to show it working at scale, and they are labelled "Seeded".

## Why

Wallets and fintechs that give each user an on-chain account pay for it per user: a new account or contract to
create, fund and keep alive, and a seed phrase or fee balance the user has to manage. Colony inverts that. The bank
is the contract, a customer is a `u64` inside it, and Protocol 30's muxed contract addresses give each customer a
real address any Stellar wallet can pay.

**Who it's for:** teams building neobank, payroll or remittance apps on Stellar that want per-user accounts and
deposit addresses without per-user contracts, and their users, who get passkey sign-in and no network fees.

| | One Stellar account per customer | One smart-wallet contract per customer | **Colony** |
|---|---|---|---|
| Created per new customer | an account (with a reserve) | a contract instance | one storage entry |
| Customer's deposit address | `G…` address | `C…` contract | `W…` (colony + member number) |
| Customer needs a seed phrase or fee balance | yes | no (passkey), but someone deploys the contract | no |
| Budgets, salaries, family accounts | off-chain | per-wallet logic | built into the one contract |

| Live on testnet now | |
|---|---|
| Members | **5,030**: 5,000 seeded by a script and disclosed, 30 created through the app's signup (most by us, testing and recording the demo) |
| Contracts deployed | **1**, whatever the member count |
| Salary streams opened | **45** |
| Fees to onboard a member | ~0.16 XLM, paid by the sponsor (batched seeding, deposit included) |
| Contract tests | **58**, all passing (`cargo test -p colony`) |

## Features

<table>
  <tr>
    <td width="50%"><img src="docs/images/signup.jpg" alt="Signup screen showing member #5017, its W-address and a fee of 0 XLM"></td>
    <td width="50%"><img src="docs/images/console.jpg" alt="Console with balance, activity table and envelopes"></td>
  </tr>
  <tr>
    <td><b>Sign up in one tap.</b> A passkey (Face ID, fingerprint or device PIN) becomes the account key. The member gets a number, a <code>W…</code> address and a 20 XLM testnet welcome deposit. The fee line reads 0.</td>
    <td><b>Console.</b> Balances, a live activity table, sends to any member with a note, withdrawals to any Stellar address, and envelopes: budget pockets with a monthly spending cap.</td>
  </tr>
  <tr>
    <td><img src="docs/images/payroll.jpg" alt="Payroll page with salary stream cards"></td>
    <td><img src="docs/images/hive.jpg" alt="Hive explorer: a honeycomb of 5,017 member cells"></td>
  </tr>
  <tr>
    <td><b>Payroll streams.</b> A salary is escrowed when the stream opens and accrues every second. The employee collects any time; the employer can stop it and get the unearned rest back.</td>
    <td><b>The hive.</b> Every member is a cell, coloured seeded or organic. Search a member number to open their public account panel.</td>
  </tr>
</table>

Also in the contract and app:

- **Pay a `W…` address from any wallet.** Money sent straight to a member's address is picked up from the token
  event and credited to that member automatically.
- **Family accounts.** A member can set a guardian, who can act for them (but can't take over their key).
- **Sponsored fees with an on-chain quota.** A relayer pays every fee; the contract caps each member at 100
  sponsored actions per UTC day.
- **Live everywhere.** Counters, feeds and stream balances update from the indexer's event stream; every action links
  to its transaction on stellar.expert.

<p align="center"><img src="docs/images/mobile.jpg" alt="Landing, console, payroll and hive on a phone" width="100%"></p>

## How it works

```mermaid
flowchart LR
  U["Browser<br>passkey or demo key"] -- "signed intent" --> API["Colony server<br>relayer + indexer"]
  API -- "execute(...) - pays the fee" --> C[("colony contract<br>one for everyone")]
  C -- "SAC transfer" --> T["XLM / USDC<br>token contracts"]
  W["Any Stellar wallet"] -- "pay W... address" --> T
  T -- "event with to_muxed_id" --> API
  C -- "events" --> API
  API -- "credit_external(member)" --> C
  API -- "REST + live events" --> U
```

1. **Sign up.** The browser creates a passkey and sends its public key. The relayer calls `join`, and the contract
   hands out the next member id. Nothing is deployed and the member holds no Stellar account.
2. **Act.** Every action (send, fill an envelope, open a stream…) is an `Intent` the member signs in the browser.
   The relayer submits it with `execute` and pays the fee; the contract checks the signature, nonce, expiry and quota.
3. **Get paid from outside.** A wallet pays the member's `W…` address. The tokens land in the colony's single
   balance, and the token's transfer event carries the member number as `to_muxed_id`. The indexer reads it and
   the operator credits that member.
4. **Show it.** The indexer stores every colony event in SQLite and serves the app over REST and server-sent events.

<details>
<summary>A sponsored passkey action, step by step</summary>

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Relayer
  participant C as colony contract
  B->>R: GET member state (nonce)
  B->>B: Intent = network, colony, signer, account, nonce, valid_until, action
  B->>B: passkey signs sha256(XDR(Intent))
  B->>R: POST /api/execute (intent + WebAuthn assertion)
  R->>C: execute(relayer, signer, account, nonce, valid_until, action, signature)
  C->>C: rpIdHash allowed? user present? challenge == intent hash?
  C->>C: secp256r1_verify, bump nonce, count quota
  C-->>R: result + events
  R-->>B: tx hash (fee paid by relayer)
```
</details>

## The contract

One contract, `contracts/colony`, is the bank. Testnet id
[`CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH`](https://stellar.expert/explorer/testnet/contract/CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH),
upgraded in place so the id never changes. Full design notes: [docs/contract.md](docs/contract.md).

### Identity: a member is a number

- `join(sponsor, signer) -> u64` gives out ids 1, 2, 3… (never reused). Only a registered sponsor may call it.
- A member's deposit address is the muxed contract address **(colony contract id, member id)**, a `W…` strkey.
  `w_address(id)` builds it on-chain, and it matches the JS SDK's `encodeMuxedContractAddress` byte for byte.
- **Storage is keyed by member id, never by a muxed address.** CAP-84 makes the host reject a muxed contract address
  anywhere in a storage key. We tested that on testnet before building
  ([docs/spike.md](docs/spike.md)): the host answered `Error(Storage, InvalidInput)`. So every key is
  `Member(u64)`, `Balance(u64, asset)`, `Envelope(u64, u32)`…, and the `W…` address is derived when needed.
- A payment to a `W…` address runs no contract code: the token contract treats it as a payment to the plain
  colony address and records the member number in its event (`to_muxed_id`). That's why outside payments are
  credited from the event (see Money).

### Authorization: members sign intents, a relayer pays

```rust
Intent { network_id, colony, signer, account, nonce, valid_until, action }   // signed: sha256(XDR(Intent))
```

- **Replay-proof.** The nonce must equal the signer's current nonce. `valid_until` is a ledger number. The network
  id and colony address are inside the hash, so an intent can't be replayed on another network or deployment.
- **Passkeys verified in the contract.** For a `Passkey` signer, the contract checks the authenticator's relying
  party against an allow-list (`set_rp`), the user-present flag, `"type":"webauthn.get"`, and that the challenge is
  the intent hash. Then it verifies the P-256 signature with `secp256r1_verify`. `Ed25519` signers exist for demo
  keys and scripts.
- **Sponsored, but limited.** When a registered relayer submits, the action counts against the signer's daily
  quota (temporary storage keyed by member and UTC day).
- **Guardians.** `account` may differ from `signer` only when the signer is that member's guardian.

### Money

| Entry point | What it does |
|---|---|
| `deposit(from, member, asset, amount)` | Token transfer into the member's `W…` address, credited in the same call. Trustless. |
| `credit_external(member, asset, amount, tx_ref)` | Admin only. Credits a payment someone sent straight to a `W…` address. Each `tx_ref` once; never more than the colony holds. |
| `Transfer` | Member to member, inside the contract, with a note of up to 64 bytes. |
| `Withdraw` | Pays out to any Stellar address. |

Amounts are `i128` stroops with checked arithmetic, never floats. Allowed assets: testnet XLM and USDC. `stats()`
reports what the colony owes; the invariant *owed ≤ held by the contract* is checked by `credit_external` and by
the smoke test.

> [!NOTE]
> `credit_external` is the one place we trust the operator. The contract can't see which member an outside
> payment was for, because no contract code runs when a `W…` address is paid. It rejects a `tx_ref` it has
> already credited (`AlreadyCredited`) and any credit that would make members owed more than the contract holds
> (`Undercollateralized`), so the operator can attribute a payment but never credit money that didn't arrive.
> `deposit` needs no trust.

### Envelopes and salary streams

- **Envelopes:** `CreateEnvelope`, `FundEnvelope`, `DrainEnvelope`, `SetEnvelopeCap`, `SpendEnvelope` (to a member
  or any address). Spending is capped per calendar month (UTC), computed from ledger time; tested across a year
  boundary and a leap day. Up to 16 per member.
- **Streams:** `OpenStream { to, asset, monthly_rate, months }` escrows `monthly_rate × months` up front.

  ```
  accrued(t) = min(escrow, floor(monthly_rate × (min(t, end) − start) / 2,592,000))   // 30-day month
  ```

  Anyone may call `tick(id)` to pay out what has accrued; the recipient's own actions settle first, too.
  `CloseStream` pays the earned part and refunds the rest. Accrual is recomputed from the start each time, so
  rounding never compounds, and at full term `accrued == escrow` exactly.
- **Time:** Protocol 30 (CAP-88) gives ledgers millisecond close times, but contracts still read whole seconds.
  Streams accrue per second on-chain, and the UI animates between ledgers.

<details>
<summary>All entry points</summary>

| Group | Functions |
|---|---|
| Members | `join`, `join_batch`, `member`, `member_of(signer)`, `w_address`, `balance`, `balances` |
| Money in | `deposit`, `deposit_batch`, `credit_external` |
| Signed actions | `execute`, `execute_batch`, `intent_hash` (`Transfer`, `Withdraw`, envelope actions, `OpenStream`, `CloseStream`, `SetGuardian`, `RotateSigner`) |
| Streams | `tick`, `stream`, `streams_of`, `envelopes` |
| Colony | `stats`, `quota_of`, `is_relayer`, `admin` |
| Admin | constructor, `set_relayer`, `add_asset`, `set_quota`, `set_rp`, `set_admin`, `upgrade` |

Events: `member_joined`, `deposited`, `external_credited`, `withdrawn`, `transferred`, `envelope_*`,
`stream_opened`, `stream_ticked`, `stream_closed`, `guardian_set`, `signer_rotated`. Member ids are topics, so
an indexer can filter by member.
</details>

## Verify it on-chain

Members #5017 (demo key) and #5018 (a real passkey, Windows Hello) were created through the web app. Their
activity, and an outside payment to a `W…` address, are on testnet:

| What | Transaction |
|---|---|
| Joins as member #5017, sponsor pays | [`22120320…`](https://stellar.expert/explorer/testnet/tx/221203204ba1c7e1c4601c28924c5aff4f310de004924dd5be41a3cef2f0dd55) |
| Welcome deposit of 20 XLM to its `W…` address | [`d041ed5a…`](https://stellar.expert/explorer/testnet/tx/d041ed5a30dce4dfca5027ea16c561746007f7a7b697e4081bcefaf894804c35) |
| Creates the "Groceries" envelope | [`c7ae29cb…`](https://stellar.expert/explorer/testnet/tx/c7ae29cbd78be24eec9b17b351010857b4385ea18ceed9d314cde75ecec834df) |
| Pays member #27 from the envelope | [`7bbb3b85…`](https://stellar.expert/explorer/testnet/tx/7bbb3b853874539248529c81216f997a47a9929e9f777252f11a156d43be2768) |
| Sends 1 XLM to member #4614 with a note | [`a9161d01…`](https://stellar.expert/explorer/testnet/tx/a9161d011d0ab864d006aa4048621c314f3dc60ecd3667f4e9f24e1cf47b464e) |
| Opens a 2-month salary stream to member #4573 | [`08a8b64b…`](https://stellar.expert/explorer/testnet/tx/08a8b64b9eff709918b3c19d2ae96e0b21fa5a6ff187e5b58628ddf6d3f4d2d4) |
| Joins as member #5018 with a passkey, sponsor pays | [`a6575078…`](https://stellar.expert/explorer/testnet/tx/a65750780293953a227de07c9973e9151c8cbd714d5863b36d210191c448cd57) |
| #5018 sends 1 XLM to #5017, signed with that passkey | [`bcd98a7f…`](https://stellar.expert/explorer/testnet/tx/bcd98a7f2fdf0b1769b36e5b0da4acc323ad12f0ba92661aec08cc9fa0ae319b) |
| A wallet pays member #9's `W…` address directly… | [`2daa112c…`](https://stellar.expert/explorer/testnet/tx/2daa112c316926dde703cfe2b67f7e4c453061add389ca4260c679ac7d29de9a) |
| …and the colony credits member #9 from the event | [`f8072b25…`](https://stellar.expert/explorer/testnet/tx/f8072b25190ed32521dfdf9c96d8235d41151270256ff07b5eaca71fe553a9fe) |

Every one of these calls the same contract. Read the colony's own numbers with the Stellar CLI (any testnet
identity works as the simulation source):

```sh
stellar contract invoke --id CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH \
  --network testnet --source-account <identity> -- stats
stellar contract invoke --id CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH \
  --network testnet --source-account <identity> -- w_address --member_id 5017
```

The full end-to-end smoke run (joins, deposit, transfer, envelope, stream, tick, close, with the balance check) is
in [docs/smoke-run.txt](docs/smoke-run.txt); the 5,000-member seeding run is in [docs/seed-run.md](docs/seed-run.md).

## How to run

Prerequisites: Node 24 (runs the TypeScript directly). For the contract: Rust with the `wasm32v1-none` target and
`stellar` CLI 30.0.1. Built with soroban-sdk 30.0.0 and `@stellar/stellar-sdk` 17.5.0.

```sh
git clone https://github.com/shinothelegend/Colony && cd Colony
npm install
cp .env.example .env               # set COLONY_OPERATOR_SECRET (the colony's admin/relayer key)
npm run server                     # indexer + relayer + API on http://localhost:8787
npm run dev -w @colony/web         # app on http://localhost:5173
```

Open http://localhost:5173 and choose **Join with a demo key** (or create a passkey: the deployed colony allows
`localhost`). The server indexes the contract's history on first start, which takes a minute or two.

> [!IMPORTANT]
> Only the colony's admin key can relay for the deployed contract. To run your own copy end to end, deploy your
> own colony (below) and put that operator key in `.env`. You can still read the deployed colony with the CLI
> commands above, without any key.

<details>
<summary>Tests, scripts and your own deployment</summary>

```sh
cargo test -p colony                       # 58 contract tests
stellar contract build --package colony    # target/wasm32v1-none/release/colony.wasm
npm run test:sdk                           # SDK unit tests (COLONY_LIVE=1 also checks intent hashes on-chain)
node scripts/api-e2e.ts                    # join → welcome deposit → transfer, stream, guardian over HTTP
node scripts/passkey-e2e.ts                # WebAuthn assertions as an authenticator makes them, incl. high-S
npm run smoke                              # on-chain smoke test with a balance check
npm run seed -- --members 5000             # seeding (resumable)
```

Deploy your own colony:

```sh
stellar keys generate operator --network testnet --fund
stellar contract deploy --wasm target/wasm32v1-none/release/colony.wasm \
  --source-account operator --network testnet --alias colony -- \
  --admin $(stellar keys address operator) --relayer $(stellar keys address operator) \
  --assets '["CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"]' \
  --quota_per_day 100 \
  --rp_id_hashes '["49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763"]'   # sha256("localhost")
```

Then set `COLONY_ID` and `COLONY_START_LEDGER` in `.env`. To allow passkeys on a public site:
`npm run set-rp -- <hostname>`. Hosting (website and server in one free Vercel project): [docs/deploy.md](docs/deploy.md).

| Variable | Meaning |
|---|---|
| `COLONY_OPERATOR_SECRET` | Admin and sponsor relayer key (`S…`). Required for the server. |
| `COLONY_CHANNEL_SECRETS` | Optional extra relayer keys, comma-separated, used round-robin. |
| `COLONY_SEEDER_PUBLIC` | Account that sponsored seeded members (powers the disclosure). |
| `COLONY_ID`, `COLONY_RPC`, `COLONY_START_LEDGER` | Override the contract, RPC and first indexed ledger. |
| `COLONY_DB`, `PORT` | SQLite path and API port. |
| `VITE_API_URL` | Web build only: the server's origin when the site is hosted elsewhere. |
</details>

## What's real, and what isn't

- **Seeded members.** 5,000 of the 5,030 members were onboarded by [`apps/server/src/seed.ts`](apps/server/src/seed.ts),
  not by people. They are real on-chain members: each joined through `join_batch`, holds testnet XLM, and signs
  its own transfers, envelope payments and salary streams. Their sponsor is a separate account,
  [`GBKVCMEC…MIF3F`](https://stellar.expert/explorer/testnet/account/GBKVCMECQ43M5ETJ3I56ITLAWXKJCORLEQANFY2RBNUNQXOJN2OMIF3F),
  so anyone can tell them apart on-chain, and the app badges them "Seeded" everywhere.
- **Demo keys** are labelled "Demo" in the app. They are Ed25519 keys kept in the browser so judges can try
  everything without a passkey.
- **Outside payments** to a `W…` address are credited by the operator (see the note above). Deposits through the
  app are trustless.
- **Testnet only.** Testnet XLM has no value. USDC is allowed by the contract, but nothing has been deposited in it
  yet.
- **Not built:** lending, swaps, a token or governance. This is the account core only.

## Project layout

```
contracts/colony     the bank: Soroban, soroban-sdk 30, 58 tests in src/test/
contracts/spike      the CAP-84 spike: W-address payments, events, storage-key rejection
packages/sdk         intent/action encoding (matches the contract's XDR), RPC client, formatting
apps/server          indexer (SQLite), sponsor relayer, REST + server-sent events API, seed script
apps/web             React 19 + Vite app: landing, join, console, payroll, hive
scripts/             smoke test, HTTP and passkey end-to-end tests
docs/                contract design, spike findings, server notes, deploy guide, run logs
```
