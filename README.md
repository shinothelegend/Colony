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
      deposits, withdrawals, transfers, family accounts, envelopes, payroll streams. 52 Rust tests;
      deployed and smoke-tested on testnet ([docs/contract.md](docs/contract.md), [docs/smoke-run.txt](docs/smoke-run.txt))
- [ ] Relayer, indexer, seeding
- [ ] Frontend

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

Prerequisites: Rust with the `wasm32v1-none` target, `stellar` CLI v30, Node 20+.

```sh
cargo test -p colony                       # contract tests
stellar contract build --package colony    # target/wasm32v1-none/release/colony.wasm

cd scripts && npm install
COLONY_OPERATOR_SECRET=S... node smoke.mjs  # end-to-end run against testnet (needs the admin/relayer key)
```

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

## Layout

```
contracts/colony   the bank (Soroban, SDK 30)
contracts/spike    Phase 0 CAP-84 spike
scripts/           smoke test (relayer-style client)
spike/             W-strkey and event-decoding scripts
docs/              spike findings, contract design, run logs
```
