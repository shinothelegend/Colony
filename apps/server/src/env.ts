import { Keypair } from "@stellar/stellar-sdk";

import { TESTNET, type ColonyConfig } from "../../../packages/sdk/src/index.ts";

export type Env = {
  cfg: ColonyConfig;
  /** Admin + main sponsor relayer. */
  operator: Keypair;
  /** Extra registered relayers used round-robin for member actions (optional). */
  channels: Keypair[];
  /** Public key of the account that sponsors seeded members (for the disclosure). */
  seederPublic: string | null;
  startLedger: number;
  port: number;
  dbPath: string;
  faucetStroops: bigint;
  autoCredit: boolean;
};

/** Ledger the colony was deployed in; the indexer starts here. */
export const DEPLOY_LEDGER = 6_298_079;

/** Sponsor of the seeded members of the deployed colony (public key; powers the "Seeded" badge). */
const SEEDER_PUBLIC = "GBKVCMECQ43M5ETJ3I56ITLAWXKJCORLEQANFY2RBNUNQXOJN2OMIF3F";

export function loadEnv(): Env {
  const secret = process.env.COLONY_OPERATOR_SECRET;
  if (!secret) throw new Error("COLONY_OPERATOR_SECRET is required (see .env.example)");
  const cfg: ColonyConfig = {
    ...TESTNET,
    rpcUrl: process.env.COLONY_RPC ?? TESTNET.rpcUrl,
    colonyId: process.env.COLONY_ID ?? TESTNET.colonyId,
  };
  const seederSecret = process.env.COLONY_SEEDER_SECRET;
  return {
    cfg,
    operator: Keypair.fromSecret(secret),
    channels: (process.env.COLONY_CHANNEL_SECRETS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => Keypair.fromSecret(s)),
    seederPublic:
      process.env.COLONY_SEEDER_PUBLIC ?? (seederSecret
        ? Keypair.fromSecret(seederSecret).publicKey()
        : cfg.colonyId === TESTNET.colonyId
          ? SEEDER_PUBLIC
          : null),
    startLedger: Number(process.env.COLONY_START_LEDGER ?? DEPLOY_LEDGER),
    port: Number(process.env.PORT ?? 8787),
    dbPath: process.env.COLONY_DB ?? "colony.sqlite",
    faucetStroops: BigInt(process.env.COLONY_FAUCET_STROOPS ?? 200_000_000), // 20 XLM
    autoCredit: process.env.COLONY_AUTO_CREDIT !== "0",
  };
}
