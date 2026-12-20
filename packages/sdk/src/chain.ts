// Minimal RPC client for the colony: simulate reads, and build/simulate/sign/send/await writes.
// Uses raw RPC rather than the generated contract client, which mis-parsed some return values.
import {
  Account,
  Contract,
  Keypair,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";

import { ERRORS, type ColonyConfig } from "./config.ts";

/** Any funded account works as the source of a simulated read. */
const READ_SOURCE = "GDMKX2WWMCFXRYK4GD2TRZLK44CKR5WMQP6A7TOGGLBUTMKPNJAQGRGY";
const BASE_FEE = "1000";

export class ColonyError extends Error {
  code: number | null;
  constructor(message: string, code: number | null) {
    super(message);
    this.code = code;
  }
  /** Contract error name, e.g. "InsufficientBalance". */
  get name_(): string | null {
    return this.code === null ? null : (ERRORS[this.code] ?? null);
  }
}

/** Turns "HostError: Error(Contract, #2) ..." into a ColonyError with code 2. */
export function parseError(raw: string): ColonyError {
  const m = /Error\(Contract, #(\d+)\)/.exec(raw);
  if (m) {
    const code = Number(m[1]);
    return new ColonyError(ERRORS[code] ?? `ContractError${code}`, code);
  }
  return new ColonyError(raw.split("\n")[0].slice(0, 300), null);
}

export type Sent = {
  hash: string;
  ledger: number;
  returnValue: unknown;
  feeCharged: bigint | null;
};

/** Per-account submission lock, so one key never races its own sequence number. */
const locks = new Map<string, Promise<unknown>>();
function serialize<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

export class Chain {
  cfg: ColonyConfig;
  server: rpc.Server;
  contract: Contract;

  constructor(cfg: ColonyConfig) {
    this.cfg = cfg;
    this.server = new rpc.Server(cfg.rpcUrl, { allowHttp: cfg.rpcUrl.startsWith("http://") });
    this.contract = new Contract(cfg.colonyId);
  }

  private build(source: Account, op: xdr.Operation) {
    return new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: this.cfg.networkPassphrase })
      .addOperation(op)
      .setTimeout(60)
      .build();
  }

  /** Simulates a call and returns its decoded result. Throws ColonyError on contract errors. */
  async view<T = unknown>(method: string, args: xdr.ScVal[] = [], contractId?: string): Promise<T> {
    const c = contractId ? new Contract(contractId) : this.contract;
    const tx = this.build(new Account(READ_SOURCE, "0"), c.call(method, ...args));
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw parseError(sim.error);
    if (!sim.result) throw new ColonyError("no result", null);
    return scValToNative(sim.result.retval) as T;
  }

  /** Simulates, signs with `kp` (the tx source, which may also authorize as itself), sends, waits. */
  invoke(kp: Keypair, method: string, args: xdr.ScVal[] = [], contractId?: string): Promise<Sent> {
    return serialize(kp.publicKey(), async () => {
      // A transaction that fails at apply changed nothing. The usual cause is a race: another
      // transaction moved a counter (the next member or stream id) after we simulated, so our
      // footprint no longer covers the key we write. Simulating again picks up the new state.
      for (let attempt = 1; ; attempt++) {
        try {
          return await this.invokeNow(kp, method, args, contractId);
        } catch (e) {
          // A send the RPC refused never ran either (another server instance used the same sequence number).
          const failed =
            e instanceof ColonyError && e.code === null && /^(transaction FAILED|send (ERROR|TRY_AGAIN_LATER))/.test(e.message);
          if (!failed || attempt >= 4) throw e;
          await new Promise((r) => setTimeout(r, 500 * attempt));
        }
      }
    });
  }

  private async invokeNow(kp: Keypair, method: string, args: xdr.ScVal[], contractId?: string): Promise<Sent> {
    const c = contractId ? new Contract(contractId) : this.contract;
    const source = await this.server.getAccount(kp.publicKey());
    const tx = this.build(source, c.call(method, ...args));
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw parseError(sim.error);
    const prepared = rpc.assembleTransaction(tx, sim).build();
    prepared.sign(kp);
    const sent = await this.server.sendTransaction(prepared);
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      throw new ColonyError(`send ${sent.status}`, null);
    }
    const res = await this.server.pollTransaction(sent.hash, {
      attempts: 40,
      sleepStrategy: () => 1_000,
    });
    if (res.status !== "SUCCESS") {
      throw new ColonyError(`transaction ${res.status} ${sent.hash}`, null);
    }
    return {
      hash: sent.hash,
      ledger: res.ledger,
      returnValue: res.returnValue ? scValToNative(res.returnValue) : null,
      feeCharged: null,
    };
  }

  async latestLedger(): Promise<number> {
    return (await this.server.getLatestLedger()).sequence;
  }

  txUrl(hash: string) {
    return `${this.cfg.explorer}/tx/${hash}`;
  }
}
