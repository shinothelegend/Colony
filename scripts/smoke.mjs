// Smoke test of the deployed colony on testnet, driven the way the relayer will drive it.
//
//   COLONY_OPERATOR_SECRET=$(stellar keys secret colony-operator) node smoke.mjs
//
// 1. joins two fresh Ed25519 members (the operator sponsors: members pay nothing, have no account)
// 2. deposits 5 XLM into member A (SAC transfer to A's W-address)
// 3. A signs a transfer to B; the operator relays it through `execute`
// 4. A creates an envelope, funds it, spends from it to B
// 5. A opens a stream to B, it accrues for a few ledgers, anyone ticks it, A closes it
// It also checks that the intent hash computed locally in JS equals the contract's `intent_hash`.
import {
  contract,
  Keypair,
  Networks,
  rpc,
  xdr,
  hash,
  nativeToScVal,
  Address,
  encodeMuxedContractAddress,
  scValToNative,
} from "@stellar/stellar-sdk";

const RPC = process.env.COLONY_RPC ?? "https://soroban-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const COLONY = process.env.COLONY_ID ?? "CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH";
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const EXPLORER = "https://stellar.expert/explorer/testnet/tx/";

const secret = process.env.COLONY_OPERATOR_SECRET;
if (!secret) {
  console.error("set COLONY_OPERATOR_SECRET (stellar keys secret colony-operator)");
  process.exit(2);
}
const operator = Keypair.fromSecret(secret);
const server = new rpc.Server(RPC);
const client = await contract.Client.from({
  contractId: COLONY,
  rpcUrl: RPC,
  networkPassphrase: PASSPHRASE,
  publicKey: operator.publicKey(),
  ...contract.basicNodeSigner(operator, PASSPHRASE),
});

const unwrap = (r) => (r && typeof r.unwrap === "function" ? r.unwrap() : r);
const log = (...a) => console.log(...a);

async function send(label, tx) {
  const sent = await tx.signAndSend();
  const h = sent.sendTransactionResponse?.hash ?? sent.getTransactionResponse?.txHash;
  let result;
  try {
    result = unwrap(sent.result);
  } catch {
    // stellar-sdk 17.5's SentTransaction.result fails to parse some Result<i128, _> returns
    // (seen on `tick`); RPC has the value, so read it there.
    const r = await server.getTransaction(h);
    if (r.status !== "SUCCESS") throw new Error(`${label}: ${r.status}`);
    result = scValToNative(r.returnValue);
  }
  log(`  ${label.padEnd(26)} -> ${typeof result === "bigint" ? result : JSON.stringify(result ?? null)}  ${EXPLORER}${h}`);
  return { result, hash: h };
}

async function read(method, args) {
  const tx = await client[method](args);
  return unwrap(tx.result);
}

// ---- intent hashing, independent of the contract ----
const sym = (s) => xdr.ScVal.scvSymbol(s);
const u64 = (n) => nativeToScVal(BigInt(n), { type: "u64" });
const u32 = (n) => nativeToScVal(Number(n), { type: "u32" });
const i128 = (n) => nativeToScVal(BigInt(n), { type: "i128" });
const addr = (a) => new Address(a).toScVal();
const str = (s) => xdr.ScVal.scvString(s);
const struct = (fields) =>
  xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: sym(k), val: fields[k] })),
  );
const variant = (name, ...vals) => xdr.ScVal.scvVec([sym(name), ...vals]);

function localIntentHash({ signer, account, nonce, validUntil, actionScVal }) {
  const intent = struct({
    network_id: xdr.ScVal.scvBytes(hash(Buffer.from(PASSPHRASE))),
    colony: addr(COLONY),
    signer: u64(signer),
    account: u64(account),
    nonce: u64(nonce),
    valid_until: u32(validUntil),
    action: actionScVal,
  });
  return hash(intent.toXDR());
}

// Native JS shape for the client + ScVal shape for local hashing, for each action we use.
const actions = {
  transfer: (to, amount, memo) => ({
    native: { tag: "Transfer", values: [{ to: BigInt(to), asset: XLM, amount: BigInt(amount), memo }] },
    scval: variant("Transfer", struct({ to: u64(to), asset: addr(XLM), amount: i128(amount), memo: str(memo) })),
  }),
  createEnvelope: (name, cap) => ({
    native: { tag: "CreateEnvelope", values: [{ name, asset: XLM, monthly_cap: BigInt(cap) }] },
    scval: variant("CreateEnvelope", struct({ name: str(name), asset: addr(XLM), monthly_cap: i128(cap) })),
  }),
  fundEnvelope: (envelope, amount) => ({
    native: { tag: "FundEnvelope", values: [{ envelope, amount: BigInt(amount) }] },
    scval: variant("FundEnvelope", struct({ envelope: u32(envelope), amount: i128(amount) })),
  }),
  spendToMember: (envelope, to, amount, memo) => ({
    native: {
      tag: "SpendEnvelope",
      values: [{ envelope, payee: { tag: "Member", values: [BigInt(to)] }, amount: BigInt(amount), memo }],
    },
    scval: variant(
      "SpendEnvelope",
      struct({ envelope: u32(envelope), payee: variant("Member", u64(to)), amount: i128(amount), memo: str(memo) }),
    ),
  }),
  openStream: (to, rate, months) => ({
    native: { tag: "OpenStream", values: [{ to: BigInt(to), asset: XLM, monthly_rate: BigInt(rate), months }] },
    scval: variant("OpenStream", struct({ to: u64(to), asset: addr(XLM), monthly_rate: i128(rate), months: u32(months) })),
  }),
  closeStream: (id) => ({
    native: { tag: "CloseStream", values: [BigInt(id)] },
    scval: variant("CloseStream", u64(id)),
  }),
};

let hashChecks = 0;
async function execute(label, member, act) {
  const m = await read("member", { member_id: member.id });
  const nonce = m.nonce;
  const { sequence } = await server.getLatestLedger();
  const validUntil = sequence + 60;
  const onChain = Buffer.from(
    await read("intent_hash", { signer: member.id, account: member.id, nonce, valid_until: validUntil, action: act.native }),
  );
  const local = localIntentHash({ signer: member.id, account: member.id, nonce, validUntil, actionScVal: act.scval });
  if (!onChain.equals(local)) throw new Error(`intent hash mismatch for ${label}`);
  hashChecks++;
  const sig = member.kp.sign(local);
  const tx = await client.execute({
    relayer: operator.publicKey(),
    signer: member.id,
    account: member.id,
    nonce,
    valid_until: validUntil,
    action: act.native,
    signature: { tag: "Ed25519", values: [sig] },
  });
  return send(label, tx);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- run
async function operatorXlm() {
  const r = await fetch(`https://horizon-testnet.stellar.org/accounts/${operator.publicKey()}`);
  const j = await r.json();
  return BigInt(Math.round(Number(j.balances.find((b) => b.asset_type === "native").balance) * 1e7));
}
const opBefore = await operatorXlm();
log(`colony ${COLONY}`);
const before = await read("stats", {});
log(`members before: ${before.members}`);

const A = { kp: Keypair.random() };
const B = { kp: Keypair.random() };
for (const [name, m] of [["A", A], ["B", B]]) {
  const tx = await client.join({
    sponsor: operator.publicKey(),
    signer: { tag: "Ed25519", values: [m.kp.rawPublicKey()] },
  });
  m.id = (await send(`join ${name}`, tx)).result;
}

const wOnChain = await read("w_address", { member_id: A.id });
const wLocal = encodeMuxedContractAddress(COLONY, A.id.toString());
log(`  A's W-address              ${wOnChain}  (matches JS: ${wOnChain === wLocal})`);
if (wOnChain !== wLocal) throw new Error("W-address mismatch");

await send(
  "deposit 5 XLM -> A",
  await client.deposit({ from: operator.publicKey(), member_id: A.id, asset: XLM, amount: 50_000_000n }),
);
await execute("A transfers 1 XLM to B", A, actions.transfer(B.id, 10_000_000n, "smoke test"));
const env = (await execute("A creates envelope", A, actions.createEnvelope("Groceries", 20_000_000n))).result;
await execute("A funds envelope 1.5", A, actions.fundEnvelope(Number(env), 15_000_000n));
await execute("A spends 0.5 to B", A, actions.spendToMember(Number(env), B.id, 5_000_000n, "lunch"));

// 1.296 XLM a month = 5 stroops a second (A has 2.5 XLM left here).
const sid = (await execute("A streams to B", A, actions.openStream(B.id, 12_960_000n, 1))).result;
await sleep(20_000);
const view = await read("stream", { stream_id: sid });
log(`  stream ${sid} after ~20s       accrued ${view.accrued} stroops (ledger time ${view.now - view.stream.start}s)`);
await send("anyone ticks the stream", await client.tick({ stream_id: sid }));
await execute("A closes the stream", A, actions.closeStream(sid));

const balA = await read("balance", { member_id: A.id, asset: XLM });
const balB = await read("balance", { member_id: B.id, asset: XLM });
const after = await read("stats", {});
const envA = (await read("envelopes", { member_id: A.id })).reduce((t, e) => t + e.balance, 0n);
log(`balances: A ${balA} + envelope ${envA}, B ${balB}  (sum ${balA + envA + balB}, deposited 50000000)`);
if (balA + envA + balB !== 50_000_000n) throw new Error("books don't balance");

// The colony's real SAC holdings must cover everything it owes.
const held = (await (await contract.Client.from({ contractId: XLM, rpcUrl: RPC, networkPassphrase: PASSPHRASE }))
  .balance({ id: COLONY })).result;
log(`members after: ${after.members}; owes ${after.liabilities[0]} XLM-stroops, holds ${held}`);
if (held < after.liabilities[0]) throw new Error("colony is undercollateralized");
log(`intent hashes checked locally: ${hashChecks}`);
// Horizon lags RPC by a ledger or so.
await sleep(6_000);
const spent = opBefore - (await operatorXlm()) - 50_000_000n;
log(`operator paid ${(Number(spent) / 1e7).toFixed(4)} XLM in fees for 2 joins + 7 sponsored calls + 1 tick`);
log("smoke test passed");
