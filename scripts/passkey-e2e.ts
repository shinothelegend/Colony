// Exercises the passkey path end to end without a browser: builds WebAuthn assertions the way an
// authenticator does (authenticatorData, clientDataJSON, DER-encoded P-256 signature, sometimes
// high-S), converts them exactly as apps/web/src/lib/wallet.ts does, and submits through the API.
//   node scripts/passkey-e2e.ts [http://localhost:8787]
import { p256 } from "@noble/curves/p256";
import { createHash, randomBytes } from "node:crypto";

import { intentHash, TESTNET, toHex, type ActionJson } from "../packages/sdk/src/index.ts";

const API = process.argv[2] ?? "http://localhost:8787";
const RP_ID = "localhost";
const sha = (b: Uint8Array) => new Uint8Array(createHash("sha256").update(b).digest());
const b64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(`${path}: ${r.status} ${j.error}`);
  return j;
}

const priv = p256.utils.randomPrivateKey();
const pub = toHex(p256.getPublicKey(priv, false));

/** What navigator.credentials.get returns for `challenge`. `highS` mimics authenticators that don't normalize. */
function assertion(challenge: Uint8Array, highS: boolean) {
  const authenticatorData = new Uint8Array([...sha(new TextEncoder().encode(RP_ID)), 0x05, 0, 0, 0, 7]);
  const clientDataJSON = new TextEncoder().encode(
    JSON.stringify({ type: "webauthn.get", challenge: b64url(challenge), origin: "http://localhost:5173", crossOrigin: false }),
  );
  const msgHash = sha(new Uint8Array([...authenticatorData, ...sha(clientDataJSON)]));
  let sig = p256.sign(msgHash, priv);
  if (highS) sig = new p256.Signature(sig.r, p256.CURVE.n - sig.s);
  return { authenticatorData, clientDataJSON, der: sig.toDERRawBytes(), msgHash };
}

// 1. Join with the passkey's public key.
const joined = await call<{ memberId: string; explorer: string }>("/api/join", { signer: { type: "passkey", publicKey: pub } });
console.log(`joined #${joined.memberId} with a P-256 passkey  ${joined.explorer}`);

// 2. Sign-in on a "new device": recover the key from an assertion over a random challenge (wallet.ts logic).
{
  const a = assertion(randomBytes(32), false);
  const sig = p256.Signature.fromDER(a.der);
  let found: string | null = null;
  for (const bit of [0, 1]) {
    const cand = toHex(sig.addRecoveryBit(bit).recoverPublicKey(a.msgHash).toRawBytes(false));
    const r = await call<{ memberId: string | null }>("/api/member-of", { signer: { type: "passkey", publicKey: cand } });
    if (r.memberId) found = r.memberId;
  }
  if (found !== joined.memberId) throw new Error(`recovery found ${found}`);
  console.log(`recovered member #${found} from a signature alone`);
}

await call("/api/faucet", { memberId: joined.memberId });

async function act(action: ActionJson, highS: boolean) {
  const m = await call<{ member: { nonce: string } }>(`/api/members/${joined.memberId}`);
  const { latestLedger } = await call<{ latestLedger: number }>("/api/health");
  const intent = { signer: joined.memberId, account: joined.memberId, nonce: m.member.nonce, validUntil: latestLedger + 60, action };
  const a = assertion(intentHash(TESTNET.networkPassphrase, TESTNET.colonyId, intent), highS);
  const signature = {
    type: "passkey" as const,
    authenticatorData: b64url(a.authenticatorData),
    clientDataJSON: b64url(a.clientDataJSON),
    signature: toHex(p256.Signature.fromDER(a.der).normalizeS().toCompactRawBytes()),
  };
  return call<{ explorer: string }>("/api/execute", { intent: { ...intent, signature } });
}

// 3. Signed actions, one with a high-S signature from the "authenticator".
const t = await act({ type: "transfer", to: "40", asset: TESTNET.assets.xlm, amount: "5000000", memo: "passkey" }, false);
console.log(`passkey transfer  ${t.explorer}`);
const e = await act({ type: "createEnvelope", name: "Rent", asset: TESTNET.assets.xlm, monthlyCap: "50000000" }, true);
console.log(`passkey envelope (high-S from the authenticator, normalized client-side)  ${e.explorer}`);

// 4. A tampered challenge must be refused.
try {
  const m = await call<{ member: { nonce: string } }>(`/api/members/${joined.memberId}`);
  const { latestLedger } = await call<{ latestLedger: number }>("/api/health");
  const intent = { signer: joined.memberId, account: joined.memberId, nonce: m.member.nonce, validUntil: latestLedger + 60, action: { type: "transfer", to: "40", asset: TESTNET.assets.xlm, amount: "1", memo: "" } as ActionJson };
  const a = assertion(randomBytes(32), false); // signed over the wrong challenge
  await call("/api/execute", {
    intent: { ...intent, signature: { type: "passkey", authenticatorData: b64url(a.authenticatorData), clientDataJSON: b64url(a.clientDataJSON), signature: toHex(p256.Signature.fromDER(a.der).normalizeS().toCompactRawBytes()) } },
  });
  throw new Error("wrong-challenge assertion accepted");
} catch (err) {
  if ((err as Error).message.includes("accepted")) throw err;
  console.log("assertion over another challenge refused:", (err as Error).message.slice(0, 70));
}
console.log("passkey e2e passed");
