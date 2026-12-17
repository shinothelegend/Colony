import { Networks } from "@stellar/stellar-sdk";

export type ColonyConfig = {
  rpcUrl: string;
  horizonUrl: string;
  networkPassphrase: string;
  colonyId: string;
  assets: { xlm: string; usdc: string };
  explorer: string;
};

/** The deployed testnet colony. */
export const TESTNET: ColonyConfig = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
  colonyId: "CBKAPBDFVAQOCIHTXXQHXUV6QX2AQ3FH73KWXDYXZULVTMEGL6DPOTUH",
  assets: {
    xlm: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    usdc: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  },
  explorer: "https://stellar.expert/explorer/testnet",
};

/** Contract error codes (contracts/colony/src/error.rs). */
export const ERRORS: Record<number, string> = {
  1: "MemberNotFound",
  2: "InsufficientBalance",
  3: "EnvelopeCapExceeded",
  4: "StreamNotActive",
  5: "NotAuthorized",
  6: "AssetNotSupported",
  7: "InvalidAmount",
  8: "BadNonce",
  9: "IntentExpired",
  10: "QuotaExceeded",
  11: "NotRelayer",
  12: "SignerTaken",
  13: "EnvelopeNotFound",
  14: "TooManyEnvelopes",
  15: "StreamNotFound",
  16: "InvalidStream",
  17: "TooManyStreams",
  18: "AlreadyCredited",
  19: "Undercollateralized",
  20: "InvalidPasskey",
  21: "SelfPayment",
  22: "MemoTooLong",
  23: "NotGuardian",
  24: "Overflow",
  25: "InvalidName",
  26: "InvalidSigner",
  27: "ContractIdUnavailable",
  28: "BatchSize",
};

export const STROOPS_PER_UNIT = 10_000_000n;
/** Streams are priced per 30-day month (contracts/colony/src/streams.rs). */
export const SECONDS_PER_MONTH = 2_592_000n;
export const MAX_BATCH_JOIN = 50;
export const MAX_BATCH_DEPOSIT = 20;
export const MAX_BATCH_EXECUTE = 20;
