// Sponsor relayer: submits members' joins and signed intents, paying the fees, and credits payments
// sent straight to members' W-addresses.
import type { Keypair } from "@stellar/stellar-sdk";

import {
  actionScVal,
  addr,
  bytes,
  Chain,
  ColonyError,
  fromHex,
  i128,
  signatureScVal,
  signerScVal,
  u32,
  u64,
  wAddress,
  type SignedIntentJson,
  type SignerJson,
} from "../../../packages/sdk/src/index.ts";
import type { Db } from "./db.ts";
import type { Env } from "./env.ts";
import type { Indexer } from "./indexer.ts";

export type RelayResult = { hash: string; ledger: number; result: unknown; explorer: string };

export class Relayer {
  env: Env;
  db: Db;
  chain: Chain;
  pool: Keypair[];
  private next = 0;

  constructor(env: Env, db: Db) {
    this.env = env;
    this.db = db;
    this.chain = new Chain(env.cfg);
    this.pool = [env.operator, ...env.channels];
  }

  /** Round-robin over sponsor accounts; each serializes its own submissions. */
  private pick(): Keypair {
    const kp = this.pool[this.next % this.pool.length];
    this.next++;
    return kp;
  }

  private out(sent: { hash: string; ledger: number; returnValue: unknown }): RelayResult {
    return { hash: sent.hash, ledger: sent.ledger, result: sent.returnValue, explorer: this.chain.txUrl(sent.hash) };
  }

  async memberOf(signer: SignerJson): Promise<bigint | null> {
    const id = await this.chain.view<bigint | undefined>("member_of", [signerScVal(signer)]);
    return id ?? null;
  }

  async join(signer: SignerJson): Promise<RelayResult & { memberId: string; wAddress: string }> {
    const existing = await this.memberOf(signer);
    if (existing !== null) throw new ColonyError("SignerTaken", 12);
    const kp = this.pick();
    const sent = await this.chain.invoke(kp, "join", [addr(kp.publicKey()), signerScVal(signer)]);
    const id = String(sent.returnValue);
    return { ...this.out(sent), memberId: id, wAddress: wAddress(this.env.cfg.colonyId, id) };
  }

  async execute(i: SignedIntentJson): Promise<RelayResult> {
    const kp = this.pick();
    const sent = await this.chain.invoke(kp, "execute", [
      addr(kp.publicKey()),
      u64(i.signer),
      u64(i.account),
      u64(i.nonce),
      u32(i.validUntil),
      actionScVal(i.action),
      signatureScVal(i.signature),
    ]);
    return this.out(sent);
  }

  async tick(streamId: string): Promise<RelayResult> {
    return this.out(await this.chain.invoke(this.pick(), "tick", [u64(streamId)]));
  }

  /** One welcome deposit per member, from the operator's testnet XLM. */
  async faucet(memberId: string): Promise<RelayResult> {
    const done =
      this.db.prepare("SELECT tx FROM faucet WHERE member = ?").get(Number(memberId)) ??
      // The event check also holds after the index was restored from an older snapshot.
      this.db
        .prepare("SELECT 1 FROM events WHERE name = 'deposited' AND m1 = ? AND json_extract(data, '$.from') = ?")
        .get(memberId, this.env.operator.publicKey());
    if (done) throw new ColonyError("This member already received the welcome deposit", null);
    // Reserve first so concurrent requests can't both pay.
    this.db.prepare("INSERT INTO faucet (member, tx, ts) VALUES (?, 'pending', ?)").run(Number(memberId), Date.now());
    try {
      const sent = await this.chain.invoke(this.env.operator, "deposit", [
        addr(this.env.operator.publicKey()),
        u64(memberId),
        addr(this.env.cfg.assets.xlm),
        i128(this.env.faucetStroops),
      ]);
      this.db.prepare("UPDATE faucet SET tx = ? WHERE member = ?").run(sent.hash, Number(memberId));
      return this.out(sent);
    } catch (e) {
      this.db.prepare("DELETE FROM faucet WHERE member = ?").run(Number(memberId));
      throw e;
    }
  }

  /**
   * Credits payments that arrived at a W-address without a colony call. Waits a few ledgers so
   * the matching `deposited` event (if any) has been indexed first.
   */
  async creditLoop(indexer: Indexer) {
    for (;;) {
      await new Promise((r) => setTimeout(r, 10_000));
      await this.creditPending(indexer);
    }
  }

  /** One pass over the payments waiting for a credit. Safe to run twice: the contract takes each tx_ref once. */
  async creditPending(indexer: Indexer) {
    if (!this.env.autoCredit) return;
    try {
      if (indexer.lagLedgers > 0) return;
      // Caught up: every event up to the RPC's latest ledger is in the index, even when none came after
      // the payment. (The last event's ledger alone would hold a credit until some later colony event.)
      const lastEvent = Number(this.db.prepare("SELECT v FROM meta WHERE k = 'ledger'").get()?.v ?? 0);
      const ledger = Math.max(lastEvent, indexer.latestLedger);
      const rows = this.db
        .prepare("SELECT * FROM external WHERE status = 'pending' AND ledger < ? ORDER BY ledger LIMIT 5")
        .all(ledger - 2) as { event_id: string; tx: string; member: number; asset: string; amount: string }[];
      for (const r of rows) {
        // A deposit_batch emits several SAC transfers per tx; tx_ref must be unique per credit.
        const ref = fromHex(r.tx);
        const sameTx = this.db.prepare("SELECT COUNT(*) AS n FROM external WHERE tx = ?").get(r.tx) as { n: number };
        if (sameTx.n > 1) {
          this.db.prepare("UPDATE external SET status = 'skipped' WHERE event_id = ?").run(r.event_id);
          continue;
        }
        try {
          const sent = await this.chain.invoke(this.env.operator, "credit_external", [
            u64(r.member),
            addr(r.asset),
            i128(r.amount),
            bytes(ref),
          ]);
          this.db.prepare("UPDATE external SET status = 'credited', credit_tx = ? WHERE event_id = ?").run(sent.hash, r.event_id);
          console.log(`[credit] member ${r.member} +${r.amount} from ${r.tx.slice(0, 8)} -> ${sent.hash.slice(0, 8)}`);
        } catch (e) {
          const code = (e as ColonyError).code;
          // AlreadyCredited, MemberNotFound, AssetNotSupported, Undercollateralized: don't retry.
          if (code === 18 || code === 1 || code === 6 || code === 19) {
            this.db
              .prepare("UPDATE external SET status = ? WHERE event_id = ?")
              .run(code === 18 ? "credited" : "skipped", r.event_id);
          } else {
            console.error("[credit]", (e as Error).message);
          }
        }
      }
    } catch (e) {
      console.error("[credit loop]", (e as Error).message);
    }
  }
}
