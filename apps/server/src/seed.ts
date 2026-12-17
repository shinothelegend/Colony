// Seeds the colony with real, explorer-verifiable members and activity on testnet.
//
//   node --env-file=.env apps/server/src/seed.ts --members 3000
//   node --env-file=.env apps/server/src/seed.ts --trickle        # a few joins + payments every few minutes
//
// Every seeded member joins through `join_batch` with the SEEDER account as sponsor, so anyone can
// tell seeded members from organic ones on-chain (members.sponsor == seeder) and the UI discloses
// the split. Member keys are derived from COLONY_SEED_SECRET, so seeded members can sign real
// intents (transfers, envelopes, streams) that the seeder relays. Progress is saved to
// .seed-state.json, so the script can be stopped and resumed.
import { Keypair } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import {
  actionScVal,
  addr,
  Chain,
  i128,
  intentHash,
  MAX_BATCH_DEPOSIT,
  MAX_BATCH_EXECUTE,
  MAX_BATCH_JOIN,
  signedIntentScVal,
  signerScVal,
  struct,
  TESTNET,
  toHex,
  u64,
  vec,
  type ActionJson,
  type SignedIntentJson,
} from "../../../packages/sdk/src/index.ts";


const args = process.argv.slice(2);
const flag = (name: string, dflt: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const TARGET = flag("members", 3000);
const TRICKLE = args.includes("--trickle");
const STATE_FILE = ".seed-state.json";
const XLM = TESTNET.assets.xlm;
const EMPLOYERS = 15;

const seederSecret = process.env.COLONY_SEEDER_SECRET;
const seedSecret = process.env.COLONY_SEED_SECRET;
if (!seederSecret || !seedSecret) throw new Error("COLONY_SEEDER_SECRET and COLONY_SEED_SECRET are required");
const seeder = Keypair.fromSecret(seederSecret);
const chain = new Chain({ ...TESTNET, rpcUrl: process.env.COLONY_RPC ?? TESTNET.rpcUrl });

type State = {
  seeder: string;
  /** key index -> member id */
  ids: Record<string, string>;
  /** key indexes whose deposit is done */
  deposited: number;
  nonces: Record<string, string>;
  phases: Record<string, boolean>;
  txs: number;
};

const state: State = existsSync(STATE_FILE)
  ? JSON.parse(readFileSync(STATE_FILE, "utf8"))
  : { seeder: seeder.publicKey(), ids: {}, deposited: 0, nonces: {}, phases: {}, txs: 0 };
if (state.seeder !== seeder.publicKey()) throw new Error("state file belongs to another seeder");
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));

const keyFor = (i: number) =>
  Keypair.fromRawEd25519Seed(createHash("sha256").update(`${seedSecret}:colony-member:${i}`).digest());

// Deterministic PRNG so a resumed run makes the same choices.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
const joinedCount = () => Object.keys(state.ids).length;

async function send(method: string, a: Parameters<Chain["invoke"]>[2]) {
  const r = await chain.invoke(seeder, method, a);
  state.txs++;
  return r;
}

// ---- phase 1: joins ----
async function joinUpTo(target: number) {
  let size = MAX_BATCH_JOIN;
  while (joinedCount() < target) {
    const from = joinedCount();
    const n = Math.min(size, target - from);
    const keys = Array.from({ length: n }, (_, k) => keyFor(from + k));
    const signers = keys.map((k) => signerScVal({ type: "ed25519", publicKey: toHex(k.rawPublicKey()) }));
    try {
      const r = await send("join_batch", [addr(seeder.publicKey()), vec(signers)]);
      const ids = r.returnValue as bigint[];
      ids.forEach((id, k) => (state.ids[String(from + k)] = id.toString()));
      save();
      log(`joined ${from + 1}..${from + n} -> #${ids[0]}..#${ids.at(-1)}  ${r.hash.slice(0, 10)}`);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("SignerTaken")) {
        // A previous run joined these but crashed before saving: recover ids from the chain.
        for (let k = 0; k < n; k++) {
          const id = await chain.view<bigint | undefined>("member_of", [signers[k]]);
          if (id === undefined) throw new Error(`key ${from + k} not joined and not free`);
          state.ids[String(from + k)] = id.toString();
        }
        save();
        continue;
      }
      if (size > 5) {
        size = Math.floor(size / 2);
        log(`join batch failed (${msg.slice(0, 80)}); batch size -> ${size}`);
        continue;
      }
      throw e;
    }
  }
}

// ---- phase 2: deposits ----
function depositFor(i: number): bigint {
  const r = rng(1000 + i)();
  if (i < EMPLOYERS) return 400_000_000n + BigInt(Math.floor(r * 200_000_000)); // 40-60 XLM
  return 3_000_000n + BigInt(Math.floor(r * 9_000_000)); // 0.3-1.2 XLM
}

async function depositUpTo(target: number) {
  while (state.deposited < Math.min(target, joinedCount())) {
    const from = state.deposited;
    const n = Math.min(MAX_BATCH_DEPOSIT, joinedCount() - from);
    const items = Array.from({ length: n }, (_, k) =>
      struct({ member_id: u64(state.ids[String(from + k)]), amount: i128(depositFor(from + k)) }),
    );
    const r = await send("deposit_batch", [addr(seeder.publicKey()), addr(XLM), vec(items)]);
    state.deposited = from + n;
    save();
    log(`deposited ${from + 1}..${from + n}  ${r.hash.slice(0, 10)}`);
  }
}

// ---- phase 3: signed activity ----
async function nonceOf(i: number): Promise<bigint> {
  const id = state.ids[String(i)];
  if (state.nonces[id] === undefined) {
    const m = await chain.view<{ nonce: bigint }>("member", [u64(id)]);
    state.nonces[id] = m.nonce.toString();
  }
  return BigInt(state.nonces[id]);
}

async function runIntents(list: { i: number; action: ActionJson }[], label: string) {
  for (let off = 0; off < list.length; off += MAX_BATCH_EXECUTE) {
    const chunk = list.slice(off, off + MAX_BATCH_EXECUTE);
    const validUntil = (await chain.latestLedger()) + 100;
    const pending: Record<string, bigint> = {};
    const intents: SignedIntentJson[] = [];
    for (const { i, action } of chunk) {
      const id = state.ids[String(i)];
      const nonce = pending[id] ?? (await nonceOf(i));
      pending[id] = nonce + 1n;
      const intent = { signer: id, account: id, nonce: nonce.toString(), validUntil, action };
      const h = intentHash(TESTNET.networkPassphrase, TESTNET.colonyId, intent);
      intents.push({ ...intent, signature: { type: "ed25519", signature: toHex(keyFor(i).sign(Buffer.from(h))) } });
    }
    try {
      const r = await send("execute_batch", [addr(seeder.publicKey()), vec(intents.map(signedIntentScVal))]);
      for (const [id, n] of Object.entries(pending)) state.nonces[id] = n.toString();
      save();
      log(`${label} ${off + 1}..${off + chunk.length}  ${r.hash.slice(0, 10)}`);
    } catch (e) {
      // Re-read nonces next time; skip this chunk rather than abort the whole seed.
      for (const id of Object.keys(pending)) delete state.nonces[id];
      log(`${label} chunk at ${off} failed: ${(e as Error).message.slice(0, 120)}`);
    }
  }
}

const memos = ["rent", "dinner", "coffee", "groceries", "tickets", "books", "gift", "split bill", "taxi", "lunch"];
const envelopeNames = ["Groceries", "Rent", "Fun", "Travel", "Savings", "Bills", "Gifts", "Transport"];

async function activity(rand: () => number, members: number, label: string) {
  const pick = (lo = EMPLOYERS) => lo + Math.floor(rand() * (members - lo));
  if (members < EMPLOYERS + 10) return;

  // Envelopes: create + fund for a slice of members.
  const envMembers = Array.from({ length: Math.min(120, Math.floor(members / 25)) }, () => pick());
  const unique = [...new Set(envMembers)];
  const created: { i: number; action: ActionJson }[] = [];
  const funded: { i: number; action: ActionJson }[] = [];
  const spent: { i: number; action: ActionJson }[] = [];
  for (const i of unique) {
    const nEnv = (await chain.view<{ envelope_count: number }>("member", [u64(state.ids[String(i)])])).envelope_count;
    const name = envelopeNames[Math.floor(rand() * envelopeNames.length)];
    created.push({ i, action: { type: "createEnvelope", name, asset: XLM, monthlyCap: String(2_000_000 + Math.floor(rand() * 8_000_000)) } });
    funded.push({ i, action: { type: "fundEnvelope", envelope: nEnv, amount: String(1_000_000 + Math.floor(rand() * 2_000_000)) } });
    spent.push({
      i,
      action: { type: "spendEnvelope", envelope: nEnv, payee: { member: state.ids[String(pick())] }, amount: String(200_000 + Math.floor(rand() * 600_000)), memo: memos[Math.floor(rand() * memos.length)] },
    });
  }
  await runIntents(created, `${label} envelopes`);
  await runIntents(funded, `${label} fund`);
  await runIntents(spent, `${label} spend`);

  // Transfers between random members.
  const transfers = Array.from({ length: Math.min(400, Math.floor(members / 8)) }, () => {
    const i = pick();
    let j = pick();
    if (j === i) j = i === members - 1 ? i - 1 : i + 1;
    return {
      i,
      action: { type: "transfer", to: state.ids[String(j)], asset: XLM, amount: String(100_000 + Math.floor(rand() * 1_500_000)), memo: memos[Math.floor(rand() * memos.length)] } as ActionJson,
    };
  });
  await runIntents(transfers, `${label} transfers`);
}

async function payroll(rand: () => number, members: number) {
  // Each "employer" streams a monthly salary to a few employees.
  const streams: { i: number; action: ActionJson }[] = [];
  for (let e = 0; e < EMPLOYERS; e++) {
    const employees = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < employees; k++) {
      const to = state.ids[String(EMPLOYERS + Math.floor(rand() * (members - EMPLOYERS)))];
      streams.push({
        i: e,
        action: { type: "openStream", to, asset: XLM, monthlyRate: String(50_000_000 + Math.floor(rand() * 100_000_000)), months: 1 },
      });
    }
  }
  await runIntents(streams, "payroll");
}

async function main() {
  const startBal = await xlmBalance();
  log(`seeder ${seeder.publicKey()}  balance ${startBal} XLM; target ${TARGET} members; have ${joinedCount()}`);

  if (!TRICKLE) {
    // Join and deposit in waves so the colony fills up gradually.
    while (joinedCount() < TARGET || state.deposited < TARGET) {
      const wave = Math.min(TARGET, joinedCount() + 500);
      await joinUpTo(wave);
      await depositUpTo(wave);
    }
    if (!state.phases.activity) {
      await activity(rng(42), joinedCount(), "seed");
      state.phases.activity = true;
      save();
    }
    if (!state.phases.payroll) {
      await payroll(rng(7), joinedCount());
      state.phases.payroll = true;
      save();
    }
    log(`done: ${joinedCount()} seeded members, ${state.txs} txs; seeder spent ${(startBal - (await xlmBalance())).toFixed(2)} XLM`);
    return;
  }

  // Trickle: keep the colony alive with a few real joins and payments every few minutes.
  let round = 0;
  for (;;) {
    round++;
    const rand = rng(Date.now() & 0xffffffff);
    const newMembers = 1 + Math.floor(rand() * 4);
    await joinUpTo(joinedCount() + newMembers);
    await depositUpTo(joinedCount());
    const members = joinedCount();
    const pick = () => EMPLOYERS + Math.floor(rand() * (members - EMPLOYERS));
    const txs = Array.from({ length: 2 + Math.floor(rand() * 6) }, () => {
      const i = pick();
      const j = pick();
      return { i, action: { type: "transfer", to: state.ids[String(j === i ? (i + 1) % members : j)], asset: XLM, amount: String(50_000 + Math.floor(rand() * 900_000)), memo: memos[Math.floor(rand() * memos.length)] } as ActionJson };
    });
    await runIntents(txs, `trickle ${round}`);
    await new Promise((r) => setTimeout(r, (120 + rand() * 240) * 1000));
  }
}

async function xlmBalance(): Promise<number> {
  const r = await fetch(`${TESTNET.horizonUrl}/accounts/${seeder.publicKey()}`);
  const j = (await r.json()) as { balances: { asset_type: string; balance: string }[] };
  return Number(j.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
}

await main();
