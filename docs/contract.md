# The `colony` contract

One Soroban contract is the whole bank. Testnet: `CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH`
(upgraded in place with `upgrade`, so the id never changes).

Source: `contracts/colony/src/`. Tests: `cargo test -p colony` (52 tests).

## Identity: a member is a number, presented as a W-address

- `join(sponsor, signer) -> u64` hands out the next member id (1, 2, 3, …; never reused). Only a sponsor relayer
  may call it, so the new member pays nothing and needs no Stellar account.
- The member's deposit address is the CAP-84 muxed contract address `W...` = (colony contract, member id).
  `w_address(id)` builds it on-chain (`codec::muxed_contract_strkey`). It matches the SDK's `MuxedAddress` and
  the JS SDK's `encodeMuxedContractAddress` byte for byte (tested in Rust and in `scripts/smoke.mjs`).
- **Storage is keyed by member id, never by a muxed address.** CAP-84 makes the host reject a muxed address
  anywhere in a storage key (we showed this on testnet, see `docs/spike.md`). So `DataKey::Member(u64)`,
  `Balance(u64, asset)`, `Envelope(u64, u32)` and so on, and the W-address is derived whenever it is needed.
- `member_of(signer)` finds a member from their key, so a returning passkey can find its account.

## Authorization: members sign intents, a relayer pays

Members have no Stellar account. They sign an `Intent`:

```
Intent { network_id, colony, signer, account, nonce, valid_until, action }
hash = sha256(XDR(Intent as ScVal))
```

- `signer` is the member who signed; `account` is the member acted on (the same, or a ward whose `guardian` is
  the signer, for family accounts). A guardian can't change the ward's guardian or key.
- `nonce` must equal the signer's current nonce (strict sequence, so no replays); `valid_until` is a ledger
  sequence. Binding `network_id` and the colony address stops replays on another network or deployment.
- Two signer kinds:
  - `Ed25519(pubkey)`: fallback demo accounts and scripts.
  - `Passkey(P-256 SEC1 pubkey)`: WebAuthn. The contract checks that the authenticator data's rpIdHash is an
    allowed relying party (`set_rp`), that the user-present flag is set, that clientDataJSON has
    `"type":"webauthn.get"` and `"challenge":"<base64url(hash)>"`, then verifies the P-256 signature over
    `authenticatorData || sha256(clientDataJSON)` with `secp256r1_verify`.
- `execute(relayer, signer, account, nonce, valid_until, action, signature)`: anyone may submit. When `relayer`
  is a registered sponsor, the action counts against the signer's daily quota (`set_quota`, default 100/day,
  temporary storage keyed by member and UTC day).
- `intent_hash(...)` returns the hash for clients that would rather simulate it than encode it. The smoke test
  encodes it locally in JS and checks it equals the contract's.

## Money

All amounts are `i128` stroops, with checked arithmetic.

| Entry point | What it does |
|---|---|
| `deposit(from, member_id, asset, amount)` | SAC transfer from `from` to the member's W-address (the SAC event carries `to_muxed_id`), credits the member |
| `credit_external(member_id, asset, amount, tx_ref)` | admin only: credits a payment someone sent straight to a W-address (a plain SAC transfer runs no colony code). Each `tx_ref` once; never more than the colony holds |
| `Action::Transfer` | member to member, internal, with a memo of up to 64 bytes |
| `Action::Withdraw` | pays out to any address |

Assets are allow-listed (`add_asset`): testnet XLM and USDC. `stats()` reports members, streams and per-asset
liabilities (main balances + envelopes + unpaid escrow). The invariant
`liabilities <= SAC balance of the colony` is checked by `credit_external` and by the smoke test.

### Why `credit_external` trusts the operator

A wallet can pay `W...` directly and the money lands in the colony, but no contract code runs, so the contract
can't see which member it was for. The indexer reads `to_muxed_id` from the SAC event, and the operator
credits that member with the transaction hash as `tx_ref`. The contract enforces that each `tx_ref` is credited
once and that the colony never owes more than it holds, but it can't prove which member the payment was for.
That's an operator attestation, and we say so. Deposits through `deposit` need no trust.

## Envelopes

Budget pockets inside a member's account: `CreateEnvelope { name, asset, monthly_cap }`, `FundEnvelope`,
`DrainEnvelope`, `SetEnvelopeCap`, `SpendEnvelope { envelope, payee: Member(id) | External(address), amount, memo }`.
Spending is capped per **calendar month (UTC)**, computed from the ledger's close time (`codec::month_index`,
tested across the Dec 31 → Jan 1 boundary and a leap day). Up to 16 envelopes per member.

## Payroll streams

`OpenStream { to, asset, monthly_rate, months (1-12) }` escrows `monthly_rate * months` from the sender at open.

```
accrued(t) = min(escrow, floor(monthly_rate * (min(t, end) - start) / 2,592,000))   // 30-day month
```

- **Seconds, not milliseconds.** CAP-88 (Protocol 30) gives the ledger header millisecond close times, but the
  host still hands contracts only the whole-second close time. The UI may interpolate between ledgers, but the
  contract's number is the authority.
- `tick(stream_id)`: anyone may call it. It pays what has accrued since the last settlement. A recipient's
  signed actions also settle their incoming streams first, so they can spend what they've earned without a tick.
- `CloseStream(id)`: sender only. Pays the recipient what accrued and refunds the rest.
- **Dust:** accrual is recomputed from the start every time, so rounding never compounds. Unaccrued remainder
  stays in escrow; at full term `accrued == escrow` exactly. Tested with a rate that doesn't divide evenly,
  over 1,000 ticks.
- Up to 16 active streams each way per member. Finished streams leave the lists on the next `open_stream`.

### Footprint rule (a bug we hit on testnet)

A transaction's storage footprint is fixed when it is simulated, but ledger time moves on before it applies.
The first version only credited the recipient when something new had accrued. Simulating `close` in the same
second as the last tick left the recipient's balance out of the footprint, and the transaction failed on apply
([tx](https://stellar.expert/explorer/testnet/tx/628ed5ce818d10996b04c75fa91efa242405422682854fc49e03632067aa704c)).
Now nothing touches a storage key only because time has passed: `settle` always writes the recipient's
balance, and completing a stream only changes its own record. A regression test checks that a zero-delta tick
and a paying tick write the same number of entries.

One time-dependent key remains: the quota counter is keyed by UTC day, so a transaction simulated just
before midnight and applied after fails. The relayer re-simulates and retries.

## Rent

Entries are extended to 30 days once they have under 7 days left. The first deployment extended every touched
entry, and the contract code, to the network maximum. That made a join cost ~0.8 XLM, and the first call after
an upgrade ~440 XLM. Entries that lapse are archived and restored automatically the next time a transaction
touches them (Protocol 23+).

## Admin

`set_relayer`, `add_asset`, `set_quota`, `set_rp` (allowed WebAuthn relying parties, as sha256(rpId)),
`set_admin`, `upgrade(wasm_hash)`. Constructor:
`(admin, relayer, assets, quota_per_day, rp_id_hashes)`.

## Events

`member_joined`, `deposited`, `external_credited`, `withdrawn`, `transferred`, `envelope_created`,
`envelope_moved`, `envelope_cap_set`, `envelope_spent`, `stream_opened`, `stream_ticked`, `stream_closed`,
`guardian_set`, `signer_rotated`. Member ids are topics, so the indexer can filter by member.

## Errors

See `src/error.rs`: `MemberNotFound = 1`, `InsufficientBalance = 2`, `EnvelopeCapExceeded = 3`,
`StreamNotActive = 4`, `NotAuthorized = 5`, … `ContractIdUnavailable = 27`.
