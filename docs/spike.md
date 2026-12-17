# Phase 0 spike: muxed contract addresses (CAP-84) on testnet

Date: 2026-12-17. Toolchain: rustc 1.100.1, soroban-sdk 30.0.0, stellar-cli 30.0.1, @stellar/stellar-sdk 17.5.0.
Testnet ledger 6297786 reported **Protocol Version: 30**.

## Deployed

| What | Value |
|---|---|
| Spike contract | `CCHUNO3SXJ3LESJMGLDFFTOEJROO5BTANA2B5LQAD5HRWOOPPY35RIPT` |
| Native XLM SAC | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Operator (deployer) | `GDMKX2WWMCFXRYK4GD2TRZLK44CKR5WMQP6A7TOGGLBUTMKPNJAQGRGY` (CLI alias `colony-operator`) |
| Test user | `GDF7RM6KYJODJUGKT5GYGVU67AHBCNIPBKMPZ7DD7VP2MSLP5ZPZL64Q` (CLI alias `colony-alice`) |
| W-address, member 4213 | `WCHUNO3SXJ3LESJMGLDFFTOEJROO5BTANA2B5LQAD5HRWOOPPY35QAAAAAAAAAAQOV4EA` |
| W-address, member 4214 | `WCHUNO3SXJ3LESJMGLDFFTOEJROO5BTANA2B5LQAD5HRWOOPPY35QAAAAAAAAAAQOYNXA` |

## Results

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | W-strkey encode: JS SDK helper, raw `StrKey.encodeMuxedContract`, and a hand-rolled CAP-84 encoder agree | pass | `spike/w-address.mjs`, `docs/spike-w-address.json` |
| 2 | W-strkey decode: JS, `stellar strkey decode`, and the contract's `MuxedAddress` all return the same C-address and id 4213 | pass | contract `inspect` simulated on testnet |
| 3 | Contract call with a W-address: `deposit` pulls 1 XLM into the contract; the SAC event carries `to_muxed_id: 4213` and the contract emits `member_deposit` with `member_id: 4213` | pass | [tx 712881ef…](https://stellar.expert/explorer/testnet/tx/712881efb8d7770339b90bea7ea8ade1c495118392eb1b2597424a6ab38b20e0) |
| 4 | Plain SAC `transfer` to a W-address, no contract code involved: lands in the same balance, event carries `to_muxed_id: 4214` | pass | [tx 90572195…](https://stellar.expert/explorer/testnet/tx/90572195189c92bf2eccde4215d20f7ff1fe6a6f01ab3ecf31f5d4198a754d6e) |
| 5 | Muxed address as a storage key | host rejects: `HostError: Error(Storage, InvalidInput)` (simulation) | CLI output |
| 6 | Plain C-address as a storage key (control) | accepted | [tx 3d4566ba…](https://stellar.expert/explorer/testnet/tx/3d4566bae9ac18fbe7304e66a36d8d7b39ce7e60a84fd8e6638e4d7110ed3862) |
| 7 | Indexer path: RPC `getEvents` on the SAC, filtered to `to = colony`, recovers member ids 4213 and 4214 from `to_muxed_id` | pass | `spike/read-events.mjs`, `docs/spike-events.json` |
| 8 | Two members, one on-chain balance: contract XLM balance = 3 XLM | pass | SAC `balance` |

`cargo test -p spike`: 5 passed.

## Protocol facts confirmed from source

- **W-strkey layout** (CAP-84): version byte `22 << 3 = 0xb0`, payload = 32-byte contract id followed by the u64 id
  **big-endian**, then CRC16-XModem little-endian, base32 without padding. 69 characters. Note that the XDR struct
  `MuxedContract { uint64 id; ContractID contractId; }` puts the id first; only the strkey puts it last.
- **SDK v30**: `MuxedAddress::address()` returns the `C...`; `MuxedAddress::id()` returns `Option<u64>`;
  `to_strkey()`/`from_str()` handle `W...`; test helper `MuxedAddress::new(&contract, id)`. Token `transfer` takes
  `to: MuxedAddress`. The JS SDK 17.5.0 has `encodeMuxedContractAddress(C, id)`, `StrKey.*MuxedContract`, and
  `extractBaseAddress`.
- **CAP-84 scope**: destination-only. SAC `transfer` accepts a W destination; `mint` and `transfer_from` with muxed
  destinations were deferred.

## Corrections to the build brief

1. **CAP-88 does not give contracts milliseconds.** CAP-88 adds `closeTimeMs` to the ledger header and lets ledgers
   close less than a second apart, but the host's only time input is still the whole-second `closeTime`.
   `env.ledger().timestamp()` in SDK v30 is documented as seconds, and there is no ms accessor in the SDK or the
   host's `env.json`. **Consequence for streams:** on-chain accrual is per second
   (`floor(rate_per_month * elapsed_s / SECONDS_PER_MONTH)`). The UI may interpolate between ledgers for a smooth
   ticker, but the authoritative number is the contract's, and the UI must snap to it after each `tick`. Copy must
   not claim "millisecond streams on-chain".
2. **A plain transfer to a W-address doesn't run contract code.** Result 4 shows a wallet or exchange can send
   to a member's W-address directly, and the funds arrive, but the colony contract is never called, so it can't
   credit the member's internal balance on-chain. Design options for Phase 1:
   - Primary path: members deposit through `colony.deposit(...)`, which makes the SAC transfer itself (result 3) and
     credits the member atomically.
   - External deposits: the indexer sees `to_muxed_id`. A `credit_external(member_id, amount, tx_ref)` callable by
     the operator credits them, with an on-chain invariant
     `sum(member balances) + escrow <= SAC balance(colony)` and `tx_ref` replay protection. This is an operator
     attestation, so the README must say so.
3. **`ui-skills-root`, `interface-design` and `impeccable` don't exist** in either cloned repo. The cloned
   `nick-skills` has `dribbble-frontend` plus art, film and hackathon-pipeline skills. `frontend-design` and
   `better-ui` are available as installed Claude Code skills. UI work will use `dribbble-frontend` (leader layout
   plus Dribbble finish; its 741 web and 431 mobile reference shots shipped with the clone), `frontend-design`
   and `better-ui`.
4. **The protocol page lists vote dates** (testnet Nov 3, mainnet Nov 23, 2026), not activation dates. Testnet is
   confirmed on Protocol 30 above.

## SDK v30 testutils quirk

Calling `try_store_by_muxed` with a muxed key in a unit test panics inside the SDK's post-call auth recorder
(`Error(Budget, ExceededLimit)` in shadow mode), so the error can't be caught as a `Result`. The unit test uses
`#[should_panic]`. With an unlimited budget it hangs. The real host error is shown on testnet (result 5). Colony
never puts muxed addresses in keys, so this only affects the negative test.

## Reproduce

```sh
cargo test -p spike
stellar contract build --package spike
node spike/w-address.mjs <C...> 4213
node spike/read-events.mjs <C... colony> CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
```
