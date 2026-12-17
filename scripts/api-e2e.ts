// End-to-end through the HTTP API only, the way the web app talks to Colony:
// a fresh Ed25519 member joins (sponsored), takes the welcome deposit, signs a transfer and a
// stream locally, and the relayer submits them. Needs the server running.
//   node scripts/api-e2e.ts [http://localhost:8787]
import { Keypair } from "@stellar/stellar-sdk";

import { intentHash, TESTNET, toHex, type ActionJson } from "../packages/sdk/src/index.ts";

const API = process.argv[2] ?? "http://localhost:8787";

async function call<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(`${path}: ${r.status} ${j.error}`);
  return j;
}

async function act(kp: Keypair, memberId: string, action: ActionJson) {
  const m = await call<{ member: { nonce: string } }>(`/api/members/${memberId}`);
  const { latestLedger } = await call<{ latestLedger: number }>("/api/health");
  const intent = { signer: memberId, account: memberId, nonce: m.member.nonce, validUntil: latestLedger + 60, action };
  const h = intentHash(TESTNET.networkPassphrase, TESTNET.colonyId, intent);
  const signature = { type: "ed25519" as const, signature: toHex(kp.sign(Buffer.from(h))) };
  return call<{ hash: string; result: unknown; explorer: string }>("/api/execute", { intent: { ...intent, signature } });
}

const a = Keypair.random();
const b = Keypair.random();
const joinA = await call<{ memberId: string; wAddress: string; explorer: string; feePaidByMember: string }>("/api/join", {
  signer: { type: "ed25519", publicKey: toHex(a.rawPublicKey()) },
});
console.log(`joined #${joinA.memberId} ${joinA.wAddress} fee ${joinA.feePaidByMember}  ${joinA.explorer}`);
const joinB = await call<{ memberId: string }>("/api/join", { signer: { type: "ed25519", publicKey: toHex(b.rawPublicKey()) } });
console.log(`joined #${joinB.memberId}`);

const again = await call<{ memberId: string | null }>("/api/member-of", {
  signer: { type: "ed25519", publicKey: toHex(a.rawPublicKey()) },
});
if (again.memberId !== joinA.memberId) throw new Error("member-of lookup failed");

const f = await call<{ explorer: string }>("/api/faucet", { memberId: joinA.memberId });
console.log(`welcome deposit  ${f.explorer}`);
try {
  await call("/api/faucet", { memberId: joinA.memberId });
  throw new Error("faucet paid twice");
} catch (e) {
  if ((e as Error).message === "faucet paid twice") throw e;
  console.log("second faucet refused (once per member)");
}

const t = await act(a, joinA.memberId, { type: "transfer", to: joinB.memberId, asset: TESTNET.assets.xlm, amount: "25000000", memo: "api e2e" });
console.log(`transfer 2.5 XLM  ${t.explorer}`);
const s = await act(a, joinA.memberId, {
  type: "openStream",
  to: joinB.memberId,
  asset: TESTNET.assets.xlm,
  monthlyRate: "25920000",
  months: 1,
});
console.log(`stream #${s.result}  ${s.explorer}`);

// A wrong signature is refused by the contract.
try {
  await act(b, joinA.memberId, { type: "transfer", to: joinB.memberId, asset: TESTNET.assets.xlm, amount: "1", memo: "" });
  throw new Error("forged intent accepted");
} catch (e) {
  if ((e as Error).message === "forged intent accepted") throw e;
  console.log("forged intent refused:", (e as Error).message.slice(0, 80));
}

// Family account: A names B guardian; B signs a payment out of A's account with B's own key.
const g = await act(a, joinA.memberId, { type: "setGuardian", guardian: joinB.memberId });
console.log(`A named #${joinB.memberId} guardian  ${g.explorer}`);
{
  const m = await call<{ member: { nonce: string }; wards: string[] }>(`/api/members/${joinB.memberId}`);
  const { latestLedger } = await call<{ latestLedger: number }>("/api/health");
  const intent = {
    signer: joinB.memberId,
    account: joinA.memberId,
    nonce: m.member.nonce,
    validUntil: latestLedger + 60,
    action: { type: "transfer", to: joinB.memberId, asset: TESTNET.assets.xlm, amount: "10000000", memo: "pocket money" } as ActionJson,
  };
  const h = intentHash(TESTNET.networkPassphrase, TESTNET.colonyId, intent);
  const r = await call<{ explorer: string }>("/api/execute", {
    intent: { ...intent, signature: { type: "ed25519", signature: toHex(b.sign(Buffer.from(h))) } },
  });
  console.log(`guardian moved 1 XLM out of A's account  ${r.explorer}`);
  for (let i = 0; i < 20; i++) {
    const w = await call<{ wards: string[] }>(`/api/members/${joinB.memberId}`);
    if (w.wards.includes(joinA.memberId)) {
      console.log(`indexer lists #${joinA.memberId} as #${joinB.memberId}'s ward`);
      break;
    }
    if (i === 19) throw new Error("ward never indexed");
    await new Promise((res) => setTimeout(res, 2000));
  }
}

const mA = await call<{ balances: Record<string, string>; streams: unknown[]; activity: unknown[] }>(`/api/members/${joinA.memberId}`);
console.log(`A balance ${mA.balances[TESTNET.assets.xlm]} stroops, ${mA.streams.length} stream(s), ${mA.activity.length} activity rows`);
console.log("api e2e passed");
