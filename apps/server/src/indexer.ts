// Follows the colony's events (and SAC transfers into it) over Stellar RPC into SQLite.
import { Address, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { EventEmitter } from "node:events";

import { getMeta, setMeta, toJson, type Db } from "./db.ts";
import type { Env } from "./env.ts";

export type IndexedEvent = {
  id: string;
  ledger: number;
  ts: number;
  tx: string;
  contract: string;
  name: string;
  m1: string | null;
  m2: string | null;
  data: Record<string, unknown>;
};

const POLL_MS = 3_000;
const PAGE = 500;

function native(v: xdr.ScVal): unknown {
  try {
    return scValToNative(v);
  } catch {
    return v.toXDR("base64");
  }
}

type IndexerEnv = Pick<Env, "cfg" | "startLedger">;

export class Indexer extends EventEmitter {
  env: IndexerEnv;
  db: Db;
  server: rpc.Server;
  latestLedger = 0;
  /** Ledgers still to read; 0 = current. Counts as behind until the first read says otherwise. */
  lagLedgers = 1;
  private stopped = false;

  constructor(env: IndexerEnv, db: Db) {
    super();
    this.env = env;
    this.db = db;
    this.server = new rpc.Server(env.cfg.rpcUrl);
  }

  private filters(): rpc.Api.EventFilter[] {
    const { cfg } = this.env;
    const colonyTopic = nativeToScVal(Address.fromString(cfg.colonyId), { type: "address" }).toXDR("base64");
    const transfer = nativeToScVal("transfer", { type: "symbol" }).toXDR("base64");
    return [
      { type: "contract", contractIds: [cfg.colonyId] },
      {
        type: "contract",
        contractIds: [cfg.assets.xlm, cfg.assets.usdc],
        topics: [[transfer, "*", colonyTopic, "**"]],
      },
    ];
  }

  async run() {
    await this.checkHistory();
    while (!this.stopped) {
      try {
        const n = await this.step();
        if (n < PAGE && this.lagLedgers === 0) await new Promise((r) => setTimeout(r, POLL_MS));
      } catch (e) {
        console.error("[indexer]", (e as Error).message);
        await this.skipLostHistory();
        await new Promise((r) => setTimeout(r, POLL_MS * 3));
      }
    }
  }

  stop() {
    this.stopped = true;
  }

  private syncing: Promise<void> | null = null;
  private syncedAt = 0;

  /** Reads everything up to the latest ledger, then returns. For hosts that only run during requests. */
  catchUp(maxAgeMs = 0): Promise<void> {
    if (Date.now() - this.syncedAt < maxAgeMs) return Promise.resolve();
    this.syncing ??= (async () => {
      try {
        for (let skipped = false; ; ) {
          try {
            await this.step();
          } catch (e) {
            if (skipped || !(await this.skipLostHistory())) throw e;
            skipped = true;
            continue;
          }
          if (this.lagLedgers === 0) break;
        }
        this.syncedAt = Date.now();
      } finally {
        this.syncing = null;
      }
    })();
    return this.syncing;
  }

  /** The ledger the saved cursor has reached. */
  private position(): number {
    const cursor = getMeta(this.db, "cursor");
    return cursor ? Number(BigInt(cursor.split("-")[0]) >> 32n) : this.env.startLedger;
  }

  /**
   * RPC keeps about seven days of events. A fresh index (no cursor yet) has to start inside that window,
   * or the colony's early history is gone for good; say so plainly instead of retrying forever.
   */
  private async checkHistory() {
    if (getMeta(this.db, "cursor")) return;
    try {
      const h = await this.server.getHealth();
      const oldest = (h as { oldestLedger?: number }).oldestLedger ?? 0;
      if (this.env.startLedger < oldest) {
        console.error(
          `[indexer] RPC history starts at ledger ${oldest}, after the colony's deploy ledger ${this.env.startLedger}. ` +
            `A fresh index would miss early events: copy an existing colony.sqlite to COLONY_DB (docs/deploy.md).`,
        );
      }
    } catch (e) {
      console.error("[indexer] health check failed:", (e as Error).message);
    }
  }

  /**
   * When the saved position is older than the RPC's history (the server was off for more than about seven days),
   * every fetch fails. Continue from the oldest ledger the RPC still has. Events in the gap are missing from the
   * feed; balances and members are unaffected, because the API reads those from the contract.
   */
  private async skipLostHistory(): Promise<boolean> {
    try {
      const oldest = Number((await this.server.getHealth() as { oldestLedger?: number }).oldestLedger ?? 0);
      const at = this.position();
      if (!oldest || at >= oldest) return false;
      console.error(`[indexer] ledgers ${at}..${oldest} are no longer on the RPC; continuing from ${oldest + 1}`);
      this.db.prepare("DELETE FROM meta WHERE k = 'cursor'").run();
      this.resumeFrom = oldest + 1;
      return true;
    } catch {
      return false; // the RPC itself is down; the next round tries again
    }
  }
  private resumeFrom = 0;

  /** Fetches and stores one page. Returns how many events it got. */
  async step(): Promise<number> {
    const cursor = getMeta(this.db, "cursor");
    const req = cursor
      ? { cursor, filters: this.filters(), limit: PAGE }
      : { startLedger: this.resumeFrom || this.env.startLedger, filters: this.filters(), limit: PAGE };
    const res = await this.server.getEvents(req as rpc.Api.GetEventsRequest);
    this.latestLedger = res.latestLedger;
    const fresh: IndexedEvent[] = [];
    this.db.exec("BEGIN");
    try {
      for (const e of res.events) {
        const ev = this.decode(e);
        if (!ev) continue;
        const r = this.db
          .prepare(
            "INSERT OR IGNORE INTO events (id, ledger, ts, tx, contract, name, m1, m2, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .run(ev.id, ev.ledger, ev.ts, ev.tx, ev.contract, ev.name, ev.m1, ev.m2, toJson(ev.data));
        if (r.changes) {
          this.apply(ev);
          fresh.push(ev);
        }
      }
      setMeta(this.db, "cursor", res.cursor);
      const last = res.events.at(-1);
      if (last) setMeta(this.db, "ledger", String(last.ledger));
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    // The RPC scans a limited span of ledgers per call, so a short page alone doesn't mean we're current.
    const behind = res.latestLedger - this.position();
    this.lagLedgers = behind > 1 ? behind : 0;
    for (const ev of fresh) this.emit("event", ev);
    return res.events.length;
  }

  private decode(e: rpc.Api.EventResponse): IndexedEvent | null {
    const contract = e.contractId ? e.contractId.contractId() : "";
    const topics = e.topic.map(native);
    const base = {
      id: e.id,
      ledger: e.ledger,
      ts: Math.floor(Date.parse(e.ledgerClosedAt) / 1000),
      tx: e.txHash,
      contract,
    };
    if (contract === this.env.cfg.colonyId) {
      const name = String(topics[0]);
      const data = native(e.value);
      let m2 = topics[2] !== undefined ? String(topics[2]) : null;
      // envelope_spent to a member: index the payee too, so it shows in their activity.
      const payee = (data as { payee?: unknown[] } | null)?.payee;
      if (name === "envelope_spent" && Array.isArray(payee) && payee[0] === "Member") m2 = String(payee[1]);
      return {
        ...base,
        name,
        m1: topics[1] !== undefined ? String(topics[1]) : null,
        m2,
        data: (data && typeof data === "object" ? data : { value: data }) as Record<string, unknown>,
      };
    }
    // SAC transfer into the colony: data is { amount, to_muxed_id } for muxed destinations, or the
    // bare amount otherwise.
    const v = native(e.value);
    const amount = typeof v === "object" && v !== null && "amount" in v ? (v as { amount: bigint }).amount : v;
    const muxId = typeof v === "object" && v !== null && "to_muxed_id" in v ? (v as { to_muxed_id: bigint }).to_muxed_id : null;
    return {
      ...base,
      name: "sac_transfer",
      m1: muxId === null ? null : String(muxId),
      m2: null,
      data: { from: topics[1], to: topics[2], asset: contract, amount, to_muxed_id: muxId },
    };
  }

  /** Maintains the derived tables and running totals. */
  private apply(ev: IndexedEvent) {
    const d = ev.data as Record<string, string | number | bigint | boolean | null>;
    const s = (x: unknown) => String(x);
    // Events arrive in ledger order, so one transaction's events are contiguous.
    if (getMeta(this.db, "last_tx") !== ev.tx) {
      setMeta(this.db, "last_tx", ev.tx);
      setMeta(this.db, "tx_count", String(Number(getMeta(this.db, "tx_count") ?? 0) + 1));
    }
    if (ev.name === "transferred" || ev.name === "envelope_spent") {
      setMeta(this.db, "moved", (BigInt(getMeta(this.db, "moved") ?? "0") + BigInt(s(d.amount))).toString());
    }
    if (["transferred", "deposited", "envelope_spent", "external_credited", "stream_ticked"].includes(ev.name)) {
      const ids = [ev.m1, ev.name === "stream_ticked" ? s(d.to) : ev.m2].filter((x): x is string => x !== null);
      for (const id of ids) this.db.prepare("UPDATE members SET last = ? WHERE id = ?").run(ev.ts, Number(id));
    }
    switch (ev.name) {
      case "member_joined":
        this.db
          .prepare("INSERT OR IGNORE INTO members (id, ledger, ts, sponsor, signer_kind, tx) VALUES (?, ?, ?, ?, ?, ?)")
          .run(Number(ev.m1), ev.ledger, ev.ts, s(d.sponsor), Number(d.signer_kind), ev.tx);
        break;
      case "stream_opened":
        this.db
          .prepare(
            `INSERT OR IGNORE INTO streams (id, sender, recipient, asset, monthly_rate, start, end_ts, escrow, paid, status, tx)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, '0', 'active', ?)`,
          )
          .run(Number(ev.m1), Number(d.from), Number(d.to), s(d.asset), s(d.monthly_rate), Number(d.start), Number(d.end), s(d.escrow), ev.tx);
        break;
      case "stream_ticked":
        this.db.prepare("UPDATE streams SET paid = ? WHERE id = ?").run(s(d.paid), Number(ev.m1));
        break;
      case "stream_closed":
        this.db
          .prepare("UPDATE streams SET paid = ?, status = ? WHERE id = ?")
          .run(s(d.paid), d.completed ? "completed" : "closed", Number(ev.m1));
        break;
      case "sac_transfer": {
        // A colony `deposit` emits its own `deposited` event in the same transaction; if there is
        // none by the time the crediter looks, it was a direct payment to the W-address.
        if (ev.m1 === null) break;
        this.db
          .prepare(
            "INSERT OR IGNORE INTO external (event_id, tx, ledger, member, asset, amount, from_addr) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .run(ev.id, ev.tx, ev.ledger, Number(ev.m1), ev.contract, s(d.amount), s(d.from));
        break;
      }
      case "deposited":
        // Same tx as the SAC transfer: not external.
        this.db
          .prepare("UPDATE external SET status = 'skipped' WHERE tx = ? AND member = ? AND status = 'pending'")
          .run(ev.tx, Number(ev.m1));
        break;
      case "external_credited":
        // Credited by any server instance: the event names the payment it covers.
        this.db
          .prepare("UPDATE external SET status = 'credited', credit_tx = ? WHERE tx = ? AND member = ? AND status = 'pending'")
          .run(ev.tx, s(d.tx_ref), Number(ev.m1));
        break;
    }
  }
}
