// JSON wire formats for members' actions, signers and signatures, and their exact ScVal encodings.
// The ScVal must match the contract's #[contracttype] encoding byte for byte, because the intent
// hash is sha256 of its XDR. Structs are ScMaps with symbol keys in sorted order; enum variants are
// ScVecs of [Symbol(name), ...values].
import { Address, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";

export type Hex = string;

export type SignerJson =
  | { type: "ed25519"; publicKey: Hex }
  | { type: "passkey"; publicKey: Hex }; // 65-byte uncompressed SEC1

export type SignatureJson =
  | { type: "ed25519"; signature: Hex }
  | {
      type: "passkey";
      authenticatorData: string; // base64url
      clientDataJSON: string; // base64url
      signature: Hex; // 64-byte r || s, low-S
    };

export type PayeeJson = { member: string } | { external: string };

/** Amounts and ids are decimal strings (stroops / u64), so JSON never loses precision. */
export type ActionJson =
  | { type: "transfer"; to: string; asset: string; amount: string; memo: string }
  | { type: "withdraw"; asset: string; amount: string; to: string }
  | { type: "createEnvelope"; name: string; asset: string; monthlyCap: string }
  | { type: "fundEnvelope"; envelope: number; amount: string }
  | { type: "drainEnvelope"; envelope: number; amount: string }
  | { type: "setEnvelopeCap"; envelope: number; amount: string }
  | { type: "spendEnvelope"; envelope: number; payee: PayeeJson; amount: string; memo: string }
  | { type: "openStream"; to: string; asset: string; monthlyRate: string; months: number }
  | { type: "closeStream"; stream: string }
  | { type: "setGuardian"; guardian: string | null }
  | { type: "rotateSigner"; signer: SignerJson };

export type IntentJson = {
  signer: string;
  account: string;
  nonce: string;
  validUntil: number;
  action: ActionJson;
};

export type SignedIntentJson = IntentJson & { signature: SignatureJson };

// ---- primitives ----
export const sym = (s: string) => xdr.ScVal.scvSymbol(s);
export const u64 = (n: bigint | number | string) => nativeToScVal(BigInt(n), { type: "u64" });
export const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
export const i128 = (n: bigint | number | string) => nativeToScVal(BigInt(n), { type: "i128" });
export const addr = (a: string) => new Address(a).toScVal();
export const str = (s: string) => xdr.ScVal.scvString(s);
export const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(Buffer.from(b));
export const bool = (b: boolean) => xdr.ScVal.scvBool(b);

export function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  return xdr.ScVal.scvMap(
    Object.keys(fields)
      .sort()
      .map((k) => new xdr.ScMapEntry({ key: sym(k), val: fields[k] })),
  );
}

export const variant = (name: string, ...vals: xdr.ScVal[]) => xdr.ScVal.scvVec([sym(name), ...vals]);
export const vec = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);
export const option = (v: xdr.ScVal | null) => v ?? xdr.ScVal.scvVoid();

export function fromHex(h: string): Uint8Array {
  const clean = h.startsWith("0x") ? h.slice(2) : h;
  if (!/^[0-9a-fA-F]*$/.test(clean) || clean.length % 2) throw new Error("bad hex");
  return Uint8Array.from(Buffer.from(clean, "hex"));
}

export const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

function fromB64url(s: string): Uint8Array {
  return Uint8Array.from(Buffer.from(s, "base64url"));
}

function fixed(h: string, len: number, what: string): Uint8Array {
  const b = fromHex(h);
  if (b.length !== len) throw new Error(`${what} must be ${len} bytes`);
  return b;
}

// ---- domain encodings ----

export function signerScVal(s: SignerJson): xdr.ScVal {
  if (s.type === "ed25519") return variant("Ed25519", bytes(fixed(s.publicKey, 32, "ed25519 key")));
  if (s.type === "passkey") return variant("Passkey", bytes(fixed(s.publicKey, 65, "passkey key")));
  throw new Error("unknown signer type");
}

export function signatureScVal(s: SignatureJson): xdr.ScVal {
  if (s.type === "ed25519") return variant("Ed25519", bytes(fixed(s.signature, 64, "signature")));
  if (s.type === "passkey")
    return variant(
      "Passkey",
      struct({
        authenticator_data: bytes(fromB64url(s.authenticatorData)),
        client_data_json: bytes(fromB64url(s.clientDataJSON)),
        signature: bytes(fixed(s.signature, 64, "signature")),
      }),
    );
  throw new Error("unknown signature type");
}

function payeeScVal(p: PayeeJson): xdr.ScVal {
  if ("member" in p) return variant("Member", u64(p.member));
  return variant("External", addr(p.external));
}

const envelopeAmount = (envelope: number, amount: string) =>
  struct({ envelope: u32(envelope), amount: i128(amount) });

export function actionScVal(a: ActionJson): xdr.ScVal {
  switch (a.type) {
    case "transfer":
      return variant("Transfer", struct({ to: u64(a.to), asset: addr(a.asset), amount: i128(a.amount), memo: str(a.memo) }));
    case "withdraw":
      return variant("Withdraw", struct({ asset: addr(a.asset), amount: i128(a.amount), to: addr(a.to) }));
    case "createEnvelope":
      return variant(
        "CreateEnvelope",
        struct({ name: str(a.name), asset: addr(a.asset), monthly_cap: i128(a.monthlyCap) }),
      );
    case "fundEnvelope":
      return variant("FundEnvelope", envelopeAmount(a.envelope, a.amount));
    case "drainEnvelope":
      return variant("DrainEnvelope", envelopeAmount(a.envelope, a.amount));
    case "setEnvelopeCap":
      return variant("SetEnvelopeCap", envelopeAmount(a.envelope, a.amount));
    case "spendEnvelope":
      return variant(
        "SpendEnvelope",
        struct({ envelope: u32(a.envelope), payee: payeeScVal(a.payee), amount: i128(a.amount), memo: str(a.memo) }),
      );
    case "openStream":
      return variant(
        "OpenStream",
        struct({ to: u64(a.to), asset: addr(a.asset), monthly_rate: i128(a.monthlyRate), months: u32(a.months) }),
      );
    case "closeStream":
      return variant("CloseStream", u64(a.stream));
    case "setGuardian":
      return variant("SetGuardian", option(a.guardian === null ? null : u64(a.guardian)));
    case "rotateSigner":
      return variant("RotateSigner", signerScVal(a.signer));
  }
  throw new Error(`unknown action ${(a as { type: string }).type}`);
}

/** sha256 of the XDR of the contract's `Intent` struct. */
export function intentHash(networkPassphrase: string, colonyId: string, i: IntentJson): Uint8Array {
  const intent = struct({
    network_id: bytes(hash(Buffer.from(networkPassphrase))),
    colony: addr(colonyId),
    signer: u64(i.signer),
    account: u64(i.account),
    nonce: u64(i.nonce),
    valid_until: u32(i.validUntil),
    action: actionScVal(i.action),
  });
  return Uint8Array.from(hash(intent.toXDR()));
}

export function signedIntentScVal(i: SignedIntentJson): xdr.ScVal {
  return struct({
    signer: u64(i.signer),
    account: u64(i.account),
    nonce: u64(i.nonce),
    valid_until: u32(i.validUntil),
    action: actionScVal(i.action),
    signature: signatureScVal(i.signature),
  });
}

/** WebAuthn challenge for an intent: base64url(hash), no padding. */
export const challengeFor = (h: Uint8Array) => Buffer.from(h).toString("base64url");
