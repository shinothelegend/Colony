# Server: indexer, sponsor relayer, seeding

`apps/server` is one Node 24 process (TypeScript run directly, no build step) with three parts:

- **Indexer** (`indexer.ts`). Polls `getEvents` from the deploy ledger (6,298,079) for every colony event, plus SAC
  `transfer` events whose destination is the colony. Stores them in SQLite (`node:sqlite`) and keeps derived tables:
  `members` (with last-activity time), `streams`, `external` (payments sent straight to a W-address) and running
  totals (`tx_count`, `moved`). New events are pushed to browsers over SSE (`/api/live`).
- **Sponsor relayer** (`relayer.ts`). Submits members' joins and signed intents with the operator key, which is the
  registered relayer and pays the fee. Members pay nothing; the contract's daily quota bounds what each member can
  make the sponsor spend.
- **Auto-credit**. A payment sent to `W…` from any wallet moves XLM into the colony but no colony code runs. The SAC
  event carries `to_muxed_id`; once the indexer has seen it (and no `deposited` event from a colony deposit in the
  same transaction), the relayer calls `credit_external(member, asset, amount, tx_ref)`. The contract refuses a
  `tx_ref` it has seen and any credit that would leave liabilities above the colony's real SAC balance.

## API

| Route | |
|---|---|
| `GET /api/health` | indexed vs latest ledger |
| `GET /api/config` | contract, assets, relayers, seeder account, faucet amount |
| `GET /api/stats` | members (seeded/organic), contracts (1), held for members, streams, transactions |
| `GET /api/growth` | cumulative members over time |
| `GET /api/hive` | every member: `[id, seeded, joined, lastActive]` |
| `GET /api/feed` | latest events |
| `GET /api/members/:id` | member, W-address, balances, envelopes, streams, quota, activity |
| `GET /api/members/recent`, `GET /api/streams`, `GET /api/tx?hash=` | lists |
| `GET /api/live` | server-sent events |
| `POST /api/join` | `{ signer }` → member id and W-address (sponsored) |
| `POST /api/execute` | `{ intent }`: a signed intent, submitted with the sponsor key |
| `POST /api/faucet` | one welcome deposit per member (testnet XLM from the operator) |
| `POST /api/tick` | settle a stream to its recipient |
| `POST /api/member-of` | which member a signer belongs to (passkey sign-in on a new device) |

POST routes are rate-limited per IP.

## Two things learned on testnet

**Counter races.** A transaction's footprint is fixed when it is simulated. `join` writes `Member(next_id)`; if
another join lands first (the seeder submits 50 at a time), `next_id` has moved and the transaction fails at apply
with a key outside its footprint. It changes nothing, so the client re-simulates and resends (up to 4 attempts,
`packages/sdk/src/chain.ts`). Streams have the same pattern with `next_stream`.

**Query shape.** With 5,000 members, a per-member correlated subquery for "last activity" took 8–17 s and blocked the
event loop (`node:sqlite` is synchronous). The indexer now maintains `members.last` and the totals as events arrive;
every read endpoint answers in under 0.5 s, and the member endpoint's time is mostly the five contract views it
simulates.

## Seeding

`apps/server/src/seed.ts --members N` derives member keys from `COLONY_SEED_SECRET`, joins them 50 per transaction,
deposits 20 per transaction (0.3–1.2 XLM each; 15 "employers" get 40–60 XLM), then runs signed activity through
`execute_batch` (20 intents per transaction): envelopes created, filled and spent, transfers between members, and
salary streams from the employers. Progress is saved in `.seed-state.json`, so it resumes after an interruption.
`--trickle` keeps adding a few members and payments every few minutes.

Measured fees: about 0.125 XLM per member to join (mostly 30 days of rent for the member and signer-index entries)
and 0.035 XLM per member to deposit.
