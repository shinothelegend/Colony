import { DatabaseSync } from "node:sqlite";

export type Db = DatabaseSync;

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);

    -- Every colony event, plus SAC transfers into the colony.
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      ledger INTEGER NOT NULL,
      ts INTEGER NOT NULL,          -- unix seconds
      tx TEXT NOT NULL,
      contract TEXT NOT NULL,
      name TEXT NOT NULL,           -- colony event name, or 'sac_transfer'
      m1 TEXT,                      -- first u64 topic (member or stream id)
      m2 TEXT,                      -- second u64 topic (transferred.to)
      data TEXT NOT NULL            -- JSON, bigints as strings
    );
    CREATE INDEX IF NOT EXISTS events_m1 ON events(name, m1);
    CREATE INDEX IF NOT EXISTS events_m2 ON events(name, m2);
    CREATE INDEX IF NOT EXISTS events_ledger ON events(ledger);
    CREATE INDEX IF NOT EXISTS events_tx ON events(tx);

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY,
      ledger INTEGER NOT NULL,
      ts INTEGER NOT NULL,
      sponsor TEXT NOT NULL,
      signer_kind INTEGER NOT NULL,
      tx TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS members_ts ON members(ts);

    CREATE TABLE IF NOT EXISTS streams (
      id INTEGER PRIMARY KEY,
      sender INTEGER NOT NULL,
      recipient INTEGER NOT NULL,
      asset TEXT NOT NULL,
      monthly_rate TEXT NOT NULL,
      start INTEGER NOT NULL,
      end_ts INTEGER NOT NULL,
      escrow TEXT NOT NULL,
      paid TEXT NOT NULL,
      status TEXT NOT NULL,         -- active | closed | completed
      tx TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS streams_sender ON streams(sender);
    CREATE INDEX IF NOT EXISTS streams_recipient ON streams(recipient);

    -- Payments sent straight to a member's W-address (no colony call in the tx).
    CREATE TABLE IF NOT EXISTS external (
      event_id TEXT PRIMARY KEY,
      tx TEXT NOT NULL,
      ledger INTEGER NOT NULL,
      member INTEGER NOT NULL,
      asset TEXT NOT NULL,
      amount TEXT NOT NULL,
      from_addr TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',   -- pending | credited | skipped
      credit_tx TEXT
    );

    CREATE TABLE IF NOT EXISTS faucet (
      member INTEGER PRIMARY KEY,
      tx TEXT NOT NULL,
      ts INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS events_m1_only ON events(m1);
    CREATE INDEX IF NOT EXISTS events_m2_only ON events(m2);
  `);
  // Migrations for databases created by earlier versions.
  const cols = (db.prepare("PRAGMA table_info(members)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("last")) {
    db.exec("ALTER TABLE members ADD COLUMN last INTEGER");
    db.exec(`
      UPDATE members SET last = (
        SELECT MAX(ts) FROM events e
        WHERE e.name IN ('transferred','deposited','envelope_spent','external_credited','stream_ticked')
          AND (e.m1 = CAST(members.id AS TEXT) OR e.m2 = CAST(members.id AS TEXT))
      )`);
  }
  if (getMeta(db, "tx_count") === null) {
    const n = db.prepare("SELECT COUNT(DISTINCT tx) AS n FROM events").get() as { n: number };
    const moved = db
      .prepare("SELECT COALESCE(SUM(CAST(json_extract(data, '$.amount') AS INTEGER)), 0) AS v FROM events WHERE name IN ('transferred', 'envelope_spent')")
      .get() as { v: number };
    const last = db.prepare("SELECT tx FROM events ORDER BY ledger DESC, id DESC LIMIT 1").get() as { tx: string } | undefined;
    setMeta(db, "tx_count", String(n.n));
    setMeta(db, "moved", String(moved.v));
    setMeta(db, "last_tx", last?.tx ?? "");
  }
  return db;
}

export function getMeta(db: Db, k: string): string | null {
  const row = db.prepare("SELECT v FROM meta WHERE k = ?").get(k) as { v: string } | undefined;
  return row?.v ?? null;
}

export function setMeta(db: Db, k: string, v: string) {
  db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(k, v);
}

/** JSON.stringify that writes bigints as strings and byte arrays as hex. */
export function toJson(v: unknown): string {
  return JSON.stringify(v, (_k, x) => {
    if (typeof x === "bigint") return x.toString();
    if (x instanceof Uint8Array) return Buffer.from(x).toString("hex");
    if (x && typeof x === "object" && (x as { type?: string }).type === "Buffer" && Array.isArray((x as { data?: unknown }).data))
      return Buffer.from((x as { data: number[] }).data).toString("hex");
    return x;
  });
}
