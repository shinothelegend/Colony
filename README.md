# Colony: the bank is the contract

Colony is a neobank core deployed exactly once. Every customer is a `u64` member id on a single Soroban
contract, presented as their own CAP-84 muxed contract address (`W...`). Members sign up with a passkey and
never hold a Stellar account. A sponsor relayer pays their fees. Each member has balances, budget envelopes
and payroll streams, so onboarding member number 10,000 deploys nothing.

Built for Stellar Hacks: Full Orbit on Protocol 30 testnet.

| | |
|---|---|
| Colony contract (testnet) | [`CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH`](https://stellar.expert/explorer/testnet/contract/CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH) |
| Contracts deployed per member | 0 |
| Assets | testnet XLM (`CDLZFC3S…`), testnet USDC (`CBIELTK6…`) |

## Status

- [x] Phase 0: muxed-address spike on testnet ([docs/spike.md](docs/spike.md))
- [x] Phase 1: `colony` contract: registry, passkey and Ed25519 auth, sponsored relaying with an on-chain quota,
      deposits, withdrawals, transfers, family accounts (guardians), envelopes, payroll streams, batch calls.
      58 Rust tests; deployed and smoke-tested on testnet ([docs/contract.md](docs/contract.md), [docs/smoke-run.txt](docs/smoke-run.txt))
- [x] Phase 2: shared TypeScript SDK, event indexer + sponsor relayer API, auto-credit of payments sent straight to a
      W-address, and a seed script that onboarded 5,000 real members ([docs/server.md](docs/server.md))
- [x] Phase 3: web app: live hive landing, passkey onboarding, console, payroll, hive explorer
- [x] Deployment config: website on Vercel, server on Render ([docs/deploy.md](docs/deploy.md))
- [ ] Public deployment and demo video

## Seeded members (disclosure)

Most members on the testnet colony were onboarded by `apps/server/src/seed.ts`, not by people. They are real
on-chain members: each joined through `join_batch`, holds testnet XLM deposited through `deposit_batch`, and signs
its own transfers, envelope payments and salary streams with an Ed25519 key derived from a secret seed. Their
sponsor is a separate account, [`GBKVCMEC…MIF3F`](https://stellar.expert/explorer/testnet/account/GBKVCMECQ43M5ETJ3I56ITLAWXKJCORLEQANFY2RBNUNQXOJN2OMIF3F),
so anyone can tell them apart on-chain (`member.sponsor`). The web app shows the seeded/organic split on the landing
page, in the hive legend and on every member panel, with a "Seeded" badge.

## How it works, briefly

- **One contract, a million deposit addresses.** A member's W-address is (colony contract, member id). Money
  sent to it lands in the colony's single balance, and the SAC event carries `to_muxed_id`.
- **Storage is keyed by member id, never by a muxed address.** CAP-84 makes the host reject a muxed address in
  a storage key (shown on testnet in the spike), so the W-address is presentation, derived when needed.
- **Passkeys, no accounts.** The contract verifies WebAuthn P-256 assertions itself (`secp256r1_verify`, with
  challenge = the intent hash and an allow-listed relying party). Members sign intents; the relayer submits them.
- **Streams per second.** CAP-88 gives ledgers millisecond close times, but contracts still see whole seconds,
  so streams accrue per second on-chain and the UI animates between ledgers.

## Run it

Prerequisites: Rust with the `wasm32v1-none` target, `stellar` CLI v30, Node 24 (runs the TypeScript directly).

```sh
cargo test -p colony                       # contract tests
stellar contract build --package colony    # target/wasm32v1-none/release/colony.wasm
npm install                                # workspaces: packages/sdk, apps/server, apps/web, scripts

cp .env.example .env                       # fill in the operator (admin + relayer) secret, see below
npm run server                             # indexer + relayer API on http://localhost:8787
npm run dev -w @colony/web                 # web app on http://localhost:5173 (proxies /api)

npm run test:sdk                           # SDK unit tests (COLONY_LIVE=1 also checks intent hashes on-chain)
node scripts/api-e2e.ts                    # join -> welcome deposit -> transfer, stream, guardian, over HTTP
node scripts/passkey-e2e.ts                # WebAuthn assertions as an authenticator makes them, incl. high-S
node --env-file=.env apps/server/src/seed.ts --members 5000   # seeding (resumable)
```

Passkeys: the contract only accepts WebAuthn assertions whose relying party hash is on its allow-list. The deployed
colony allows `localhost`; a public host needs `set_rp` from the admin first.

Deploying your own colony:

```sh
stellar keys generate operator --network testnet --fund
stellar contract deploy --wasm target/wasm32v1-none/release/colony.wasm \
  --source-account operator --network testnet --alias colony -- \
  --admin $(stellar keys address operator) --relayer $(stellar keys address operator) \
  --assets '["CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"]' \
  --quota_per_day 100 \
  --rp_id_hashes '["49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763"]'  # sha256("localhost")
```

## Deploy

The website goes on Vercel (`vercel.json`). The server goes on Render (`render.yaml`), because it runs nonstop
and keeps its index on disk. Set `VITE_API_URL` on Vercel to the server's URL, then allow the site's hostname for
passkeys with `npm run set-rp -- <hostname>`. The full steps, and the testnet RPC history window to watch out
for, are in [docs/deploy.md](docs/deploy.md).

## Layout

```
contracts/colony     the bank (Soroban, SDK 30)
contracts/spike      Phase 0 CAP-84 spike
packages/sdk         intent/action encoding (matches the contract's XDR), RPC client, formatting
apps/server          indexer (SQLite), sponsor relayer, HTTP + SSE API, seed script
apps/web             React app: landing hive, onboarding, console, payroll, hive explorer
scripts/             smoke test and HTTP end-to-end test
spike/               W-strkey and event-decoding scripts
docs/                spike findings, contract design, server notes, run logs
```
