// node --test packages/sdk/src/*.test.ts
// Offline unit tests, plus one live check (COLONY_LIVE=1) that the local intent hash equals the
// deployed contract's `intent_hash`.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accruedAt,
  actionScVal,
  Chain,
  formatStroops,
  intentHash,
  parseAmount,
  TESTNET,
  u32,
  u64,
  wAddress,
  type ActionJson,
} from "./index.ts";

const XLM = TESTNET.assets.xlm;

test("formats and parses stroops", () => {
  assert.equal(formatStroops(12_345_678_9012n), "12,345.6789012");
  assert.equal(formatStroops(-5n), "-0.0000005");
  assert.equal(formatStroops(10_000_000n, 2), "1.00");
  assert.equal(parseAmount("12.5"), 125_000_000n);
  assert.equal(parseAmount("0.0000001"), 1n);
  assert.throws(() => parseAmount("1.00000001"));
  assert.throws(() => parseAmount("-1"));
});

test("accrual matches the contract formula", () => {
  const s = { monthly_rate: 30_000_000_000n, start: 100n, end: 100n + 3n * 2_592_000n, escrow: 90_000_000_000n };
  assert.equal(accruedAt(s, 100n), 0n);
  assert.equal(accruedAt(s, 101n), 11_574n);
  assert.equal(accruedAt(s, 100n + 864_000n), 10_000_000_000n);
  assert.equal(accruedAt(s, 10n ** 12n), s.escrow);
});

test("W-address for a member", () => {
  const w = wAddress(TESTNET.colonyId, "9");
  assert.equal(w, "WBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOAAAAAAAAAAABF55C");
});

test("every action encodes", () => {
  const actions: ActionJson[] = [
    { type: "transfer", to: "2", asset: XLM, amount: "1", memo: "m" },
    { type: "withdraw", asset: XLM, amount: "1", to: TESTNET.colonyId },
    { type: "createEnvelope", name: "Food", asset: XLM, monthlyCap: "10" },
    { type: "fundEnvelope", envelope: 0, amount: "1" },
    { type: "drainEnvelope", envelope: 0, amount: "1" },
    { type: "setEnvelopeCap", envelope: 0, amount: "1" },
    { type: "spendEnvelope", envelope: 0, payee: { member: "2" }, amount: "1", memo: "" },
    { type: "spendEnvelope", envelope: 0, payee: { external: XLM }, amount: "1", memo: "" },
    { type: "openStream", to: "2", asset: XLM, monthlyRate: "100", months: 1 },
    { type: "closeStream", stream: "1" },
    { type: "setGuardian", guardian: null },
    { type: "setGuardian", guardian: "3" },
    { type: "rotateSigner", signer: { type: "ed25519", publicKey: "00".repeat(32) } },
  ];
  for (const a of actions) assert.ok(actionScVal(a).toXDR().length > 0, a.type);
});

test("intent hash equals the deployed contract's", { skip: !process.env.COLONY_LIVE }, async () => {
  const chain = new Chain(TESTNET);
  const cases: ActionJson[] = [
    { type: "transfer", to: "2", asset: XLM, amount: "12345", memo: "rent" },
    { type: "spendEnvelope", envelope: 1, payee: { external: XLM }, amount: "5", memo: "" },
    { type: "setGuardian", guardian: null },
    { type: "rotateSigner", signer: { type: "passkey", publicKey: "04" + "11".repeat(64) } },
  ];
  for (const action of cases) {
    const i = { signer: "1", account: "1", nonce: "3", validUntil: 123456, action };
    const local = Buffer.from(intentHash(TESTNET.networkPassphrase, TESTNET.colonyId, i));
    const remote = await chain.view<Buffer>("intent_hash", [
      u64(i.signer),
      u64(i.account),
      u64(i.nonce),
      u32(i.validUntil),
      actionScVal(action),
    ]);
    assert.equal(local.toString("hex"), Buffer.from(remote).toString("hex"), action.type);
  }
});
