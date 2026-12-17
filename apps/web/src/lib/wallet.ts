// The member's key lives in this browser: a passkey (primary) or, clearly labeled, a demo Ed25519
// key stored in localStorage. Either way the key signs an intent hash and the relayer submits it.
import { p256 } from "@noble/curves/p256";
import { sha256 } from "@noble/hashes/sha256";
import { Keypair } from "@stellar/stellar-sdk";

import { intentHash, toHex, type ActionJson, type SignatureJson, type SignerJson } from "@sdk/encode.ts";
import { api, getConfig, type MemberView } from "./api.ts";

export type Account =
  | { kind: "passkey"; memberId: string; publicKey: string; credentialId: string; createdAt: number }
  | { kind: "demo"; memberId: string; publicKey: string; secret: string; createdAt: number };

const KEY = "colony.account.v1";

export function loadAccount(): Account | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

export function saveAccount(a: Account) {
  localStorage.setItem(KEY, JSON.stringify(a));
  window.dispatchEvent(new Event("colony:account"));
}

export function forgetAccount() {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("colony:account"));
}

export function signerOf(a: Pick<Account, "kind" | "publicKey">): SignerJson {
  return a.kind === "passkey" ? { type: "passkey", publicKey: a.publicKey } : { type: "ed25519", publicKey: a.publicKey };
}

const b64url = (b: ArrayBuffer | Uint8Array) => {
  const bytes = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const passkeysSupported = () =>
  typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials?.create;

/** Creates a P-256 passkey and returns its uncompressed public key (65 bytes, hex) and credential id. */
export async function createPasskey(): Promise<{ publicKey: string; credentialId: string }> {
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const cred = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "Colony", id: location.hostname },
      user: { id: userId, name: `Colony member · ${new Date().toISOString().slice(0, 10)}`, displayName: "Colony member" },
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
      attestation: "none",
      timeout: 120_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("No passkey was created.");
  const res = cred.response as AuthenticatorAttestationResponse;
  if (res.getPublicKeyAlgorithm() !== -7) throw new Error("This authenticator did not make a P-256 key.");
  const spki = res.getPublicKey();
  if (!spki) throw new Error("This browser did not return the passkey's public key.");
  const raw = new Uint8Array(spki).slice(-65);
  if (raw[0] !== 0x04) throw new Error("Unexpected public key format.");
  return { publicKey: toHex(raw), credentialId: b64url(cred.rawId) };
}

type Assertion = { authenticatorData: Uint8Array; clientDataJSON: Uint8Array; der: Uint8Array; credentialId: string };

async function getAssertion(challenge: Uint8Array, credentialId?: string): Promise<Assertion> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: challenge as BufferSource,
      rpId: location.hostname,
      allowCredentials: credentialId ? [{ type: "public-key", id: fromB64url(credentialId) as BufferSource }] : [],
      userVerification: "preferred",
      timeout: 120_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("The passkey prompt was dismissed.");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    authenticatorData: new Uint8Array(r.authenticatorData),
    clientDataJSON: new Uint8Array(r.clientDataJSON),
    der: new Uint8Array(r.signature),
    credentialId: b64url(cred.rawId),
  };
}

/**
 * Signs in on any device that has the passkey: asks for an assertion over a random challenge,
 * recovers the two candidate P-256 public keys from the signature, and asks the colony which one
 * is a member.
 */
export async function recoverPasskeyAccount(): Promise<Account> {
  const a = await getAssertion(crypto.getRandomValues(new Uint8Array(32)));
  const msg = sha256(new Uint8Array([...a.authenticatorData, ...sha256(a.clientDataJSON)]));
  const sig = p256.Signature.fromDER(a.der);
  for (const bit of [0, 1]) {
    let pub: string;
    try {
      pub = toHex(sig.addRecoveryBit(bit).recoverPublicKey(msg).toRawBytes(false));
    } catch {
      continue;
    }
    const { memberId } = await api<{ memberId: string | null }>("/api/member-of", {
      signer: { type: "passkey", publicKey: pub },
    });
    if (memberId) {
      const acct: Account = { kind: "passkey", memberId, publicKey: pub, credentialId: a.credentialId, createdAt: Date.now() };
      saveAccount(acct);
      return acct;
    }
  }
  throw new Error("That passkey isn't a Colony member yet. Open an account first.");
}

export function newDemoKey() {
  const kp = Keypair.random();
  return { publicKey: toHex(kp.rawPublicKey()), secret: kp.secret() };
}

async function signHash(a: Account, hash: Uint8Array): Promise<SignatureJson> {
  if (a.kind === "demo") {
    return { type: "ed25519", signature: toHex(Keypair.fromSecret(a.secret).sign(Buffer.from(hash))) };
  }
  const s = await getAssertion(hash, a.credentialId);
  return {
    type: "passkey",
    authenticatorData: b64url(s.authenticatorData),
    clientDataJSON: b64url(s.clientDataJSON),
    signature: toHex(p256.Signature.fromDER(s.der).normalizeS().toCompactRawBytes()),
  };
}

export type Receipt = { hash: string; ledger: number; result: unknown; explorer: string };

/**
 * Signs `action` and has the relayer submit it. Fees are sponsored. `account` is the member acted
 * for: the signer's own account, or a ward that named the signer as guardian. The nonce is always
 * the signer's.
 */
export async function act(a: Account, action: ActionJson, account: string = a.memberId): Promise<Receipt> {
  const cfg = await getConfig();
  const [m, health] = await Promise.all([
    api<MemberView>(`/api/members/${a.memberId}`),
    api<{ latestLedger: number }>("/api/health"),
  ]);
  const intent = {
    signer: a.memberId,
    account,
    nonce: m.member.nonce,
    validUntil: health.latestLedger + 120,
    action,
  };
  const hash = intentHash(cfg.networkPassphrase, cfg.colonyId, intent);
  const signature = await signHash(a, hash);
  return api<Receipt>("/api/execute", { intent: { ...intent, signature } });
}
