// HTTP API: live colony state for the frontend, and the sponsor relayer endpoints.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import {
  ColonyError,
  signerScVal,
  u64,
  wAddress,
  type SignedIntentJson,
  type SignerJson,
} from "../../../packages/sdk/src/index.ts";
import { getMeta, toJson, type Db } from "./db.ts";
import type { Env } from "./env.ts";
import type { IndexedEvent, Indexer } from "./indexer.ts";
import type { Relayer } from "./relayer.ts";

type Handler = (req: IncomingMessage, url: URL, body: unknown) => Promise<unknown>;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Per-IP fixed-window limits for the endpoints that cost the sponsor money. */
const LIMITS: Record<string, { max: number; windowMs: number }> = {
  join: { max: 10, windowMs: 3_600_000 },
  execute: { max: 240, windowMs: 3_600_000 },
  faucet: { max: 5, windowMs: 3_600_000 },
  tick: { max: 120, windowMs: 3_600_000 },
};
const hits = new Map<string, { n: number; reset: number }>();
function limit(kind: string, ip: string) {
  const l = LIMITS[kind];
  const key = `${kind}:${ip}`;
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + l.windowMs });
    return;
  }
  if (++h.n > l.max) throw new HttpError(429, `Too many ${kind} requests; try again later`);
}

const MEMBER_EVENTS = [
  "member_joined",
  "deposited",
  "external_credited",
  "withdrawn",
  "transferred",
  "envelope_created",
  "envelope_moved",
  "envelope_cap_set",
  "envelope_spent",
  "guardian_set",
  "signer_rotated",
];

function row(e: { id: string; ledger: number; ts: number; tx: string; name: string; m1: string | null; m2: string | null; data: string }) {
  return { ...e, data: JSON.parse(e.data) };
}

/** Small TTL cache for chain reads that many clients poll. */
const cache = new Map<string, { at: number; v: Promise<unknown> }>();
function cached<T>(key: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ms) return c.v as Promise<T>;
  const v = fn();
  cache.set(key, { at: Date.now(), v });
  v.catch(() => cache.delete(key));
  return v;
}

/**
 * The request handler. `onDemand` is for hosts that only run during requests (a Vercel function): each request
 * first brings the index up to date, and /api/live answers at once instead of holding the connection open.
 */
export function createHandler(env: Env, db: Db, indexer: Indexer, relayer: Relayer, { onDemand = false } = {}) {
  const chain = relayer.chain;
  const seeder = env.seederPublic;

  const memberSql = (id: number) => db.prepare("SELECT * FROM members WHERE id = ?").get(id);

  const routes: Record<string, Handler> = {
    "GET /api/health": async () => ({
      ok: true,
      colony: env.cfg.colonyId,
      indexedLedger: Number(db.prepare("SELECT v FROM meta WHERE k = 'ledger'").get()?.v ?? 0),
      latestLedger: indexer.latestLedger,
      catchingUp: indexer.lagLedgers > 0,
    }),

    "GET /api/config": async () => ({
      ...env.cfg,
      relayers: relayer.pool.map((k) => k.publicKey()),
      seeder,
      faucetStroops: env.faucetStroops.toString(),
    }),

    "GET /api/stats": async () => {
      const chainStats = await cached("stats", 4_000, () =>
        chain.view<{ members: bigint; streams: bigint; assets: string[]; liabilities: bigint[] }>("stats"),
      );
      const indexed = db.prepare("SELECT COUNT(*) AS n FROM members").get() as { n: number };
      const seeded = seeder
        ? (db.prepare("SELECT COUNT(*) AS n FROM members WHERE sponsor = ?").get(seeder) as { n: number }).n
        : 0;
      const txs = { n: Number(getMeta(db, "tx_count") ?? 0) };
      const active = db
        .prepare("SELECT COUNT(*) AS n FROM streams WHERE status = 'active' AND end_ts > ?")
        .get(Math.floor(Date.now() / 1000)) as { n: number };
      const moved = { v: getMeta(db, "moved") ?? "0" };
      return {
        contracts: 1,
        members: chainStats.members.toString(),
        membersIndexed: indexed.n,
        seededMembers: seeded,
        organicMembers: indexed.n - seeded,
        streamsOpened: chainStats.streams.toString(),
        streamsActive: active.n,
        transactions: txs.n,
        movedInternally: String(moved.v),
        tvl: chainStats.assets.map((a, i) => ({ asset: a, stroops: chainStats.liabilities[i].toString() })),
        latestLedger: indexer.latestLedger,
      };
    },

    /** Cumulative member count over time, at most ~240 points. */
    "GET /api/growth": async () => {
      const rows = db.prepare("SELECT ts, sponsor FROM members ORDER BY id").all() as { ts: number; sponsor: string }[];
      if (!rows.length) return { points: [] };
      const step = Math.max(1, Math.ceil(rows.length / 240));
      const points: { ts: number; members: number; seeded: number }[] = [];
      let seeded = 0;
      rows.forEach((r, i) => {
        if (r.sponsor === seeder) seeded++;
        if (i % step === step - 1 || i === rows.length - 1) points.push({ ts: r.ts, members: i + 1, seeded });
      });
      return { points };
    },

    /** Every member as a cell: [id, seeded 0/1, joined ts, last activity ts]. */
    "GET /api/hive": () =>
      cached("hive", 3_000, async () => {
        const members = db
          .prepare("SELECT id, sponsor = ? AS seeded, ts, COALESCE(last, ts) AS last FROM members ORDER BY id")
          .all(seeder ?? "") as { id: number; seeded: number; ts: number; last: number }[];
        return { cells: members.map((m) => [m.id, m.seeded, m.ts, m.last]) };
      }),

    "GET /api/feed": async (_req, url) => {
      const n = Math.min(100, Number(url.searchParams.get("limit") ?? 30));
      const rows = db
        .prepare("SELECT * FROM events WHERE name != 'sac_transfer' ORDER BY ledger DESC, id DESC LIMIT ?")
        .all(n) as Parameters<typeof row>[0][];
      return { events: rows.map(row) };
    },

    "GET /api/members/recent": async (_req, url) => {
      const n = Math.min(200, Number(url.searchParams.get("limit") ?? 24));
      const rows = db.prepare("SELECT * FROM members ORDER BY id DESC LIMIT ?").all(n) as { id: number; sponsor: string }[];
      return { members: rows.map((m) => ({ ...m, seeded: m.sponsor === seeder, wAddress: wAddress(env.cfg.colonyId, String(m.id)) })) };
    },

    "GET /api/streams": async (_req, url) => {
      const status = url.searchParams.get("status") ?? "active";
      const rows = db.prepare("SELECT * FROM streams WHERE status = ? ORDER BY id DESC LIMIT 100").all(status);
      return { streams: rows };
    },

    "GET /api/tx": async (_req, url) => {
      const tx = url.searchParams.get("hash") ?? "";
      return { events: (db.prepare("SELECT * FROM events WHERE tx = ? ORDER BY id").all(tx) as Parameters<typeof row>[0][]).map(row) };
    },

    "POST /api/member-of": async (_req, _url, body) => {
      const signer = (body as { signer?: SignerJson }).signer;
      if (!signer) throw new HttpError(400, "signer required");
      signerScVal(signer);
      const id = await relayer.memberOf(signer);
      return { memberId: id === null ? null : id.toString() };
    },

    "POST /api/join": async (req, _url, body) => {
      limit("join", ip(req));
      const signer = (body as { signer?: SignerJson }).signer;
      if (!signer) throw new HttpError(400, "signer required");
      signerScVal(signer); // validates shape and lengths
      const r = await relayer.join(signer);
      return { ...r, feePaidByMember: "0" };
    },

    "POST /api/execute": async (req, _url, body) => {
      limit("execute", ip(req));
      const intent = (body as { intent?: SignedIntentJson }).intent;
      if (!intent) throw new HttpError(400, "intent required");
      const r = await relayer.execute(intent);
      return { ...r, feePaidByMember: "0" };
    },

    "POST /api/faucet": async (req, _url, body) => {
      limit("faucet", ip(req));
      const id = String((body as { memberId?: string }).memberId ?? "");
      if (!/^\d+$/.test(id)) throw new HttpError(400, "memberId required");
      return relayer.faucet(id);
    },

    "POST /api/tick": async (req, _url, body) => {
      limit("tick", ip(req));
      const id = String((body as { streamId?: string }).streamId ?? "");
      if (!/^\d+$/.test(id)) throw new HttpError(400, "streamId required");
      return relayer.tick(id);
    },
  };

  async function member(id: string) {
    const n = Number(id);
    const [m, balances, envelopes, lists, quota] = await Promise.all([
      chain.view("member", [u64(id)]),
      chain.view<Map<string, bigint> | Record<string, bigint>>("balances", [u64(id)]),
      chain.view("envelopes", [u64(id)]),
      chain.view<[bigint[], bigint[]]>("streams_of", [u64(id)]),
      chain.view<[number, number]>("quota_of", [u64(id)]),
    ]);
    const ids = [...lists[0], ...lists[1]];
    const streams = await Promise.all(ids.map((s) => chain.view("stream", [u64(s)])));
    const placeholders = MEMBER_EVENTS.map(() => "?").join(",");
    // Three indexed lookups instead of one OR across the whole table.
    const activity = (
      db
        .prepare(
          `SELECT * FROM (
             SELECT * FROM events WHERE m1 = ? AND name IN (${placeholders})
             UNION
             SELECT * FROM events WHERE m2 = ? AND name IN (${placeholders})
             UNION
             SELECT * FROM events WHERE name LIKE 'stream_%' AND m1 IN
               (SELECT CAST(id AS TEXT) FROM streams WHERE sender = ? UNION SELECT CAST(id AS TEXT) FROM streams WHERE recipient = ?)
           ) ORDER BY ledger DESC, id DESC LIMIT 50`,
        )
        .all(id, ...MEMBER_EVENTS, id, ...MEMBER_EVENTS, n, n) as Parameters<typeof row>[0][]
    ).map(row);
    // Members whose latest guardian_set names this member.
    const latest = new Map<string, string | null>();
    for (const r of db
      .prepare("SELECT m1, json_extract(data, '$.guardian') AS g FROM events WHERE name = 'guardian_set' ORDER BY ledger, id")
      .all() as { m1: string; g: string | number | null }[]) {
      latest.set(r.m1, r.g === null ? null : String(r.g));
    }
    const wards = [...latest].filter(([, g]) => g === id).map(([w]) => w);
    const indexed = memberSql(n) as { sponsor: string } | undefined;
    return {
      member: m,
      wAddress: wAddress(env.cfg.colonyId, id),
      seeded: indexed ? indexed.sponsor === seeder : null,
      balances: balances instanceof Map ? Object.fromEntries(balances) : balances,
      envelopes,
      streamsOut: lists[0],
      streamsIn: lists[1],
      streams,
      quota: { used: quota[0], perDay: quota[1] },
      faucetUsed: Boolean(
        db.prepare("SELECT 1 FROM faucet WHERE member = ?").get(n) ??
          db
            .prepare("SELECT 1 FROM events WHERE name = 'deposited' AND m1 = ? AND json_extract(data, '$.from') = ?")
            .get(String(n), env.operator.publicKey()),
      ),
      wards,
      activity,
    };
  }

  // ---- SSE: new events as they are indexed ----
  // Each response ends after it carries new events, or after 20 s with none. The browser's EventSource reconnects
  // by itself and sends Last-Event-ID, and the reply starts with anything newer, so nothing is lost in between.
  // Short responses also get through proxies that hold an open stream back until it ends (a Cloudflare tunnel does).
  const clients = new Set<ServerResponse>();
  const frame = (ev: IndexedEvent) => `id: ${ev.id}\ndata: ${toJson(ev)}\n\n`;
  const latestId = () =>
    (db.prepare("SELECT id FROM events WHERE name != 'sac_transfer' ORDER BY id DESC LIMIT 1").get() as { id: string } | undefined)?.id;
  let pending: IndexedEvent[] = [];
  indexer.on("event", (ev: IndexedEvent) => {
    if (ev.name === "sac_transfer") return;
    // Events of one ledger arrive together: send them in one response.
    if (pending.push(ev) > 1) return;
    setImmediate(() => {
      const msg = pending.map(frame).join("");
      pending = [];
      for (const c of clients) c.end(msg);
      clients.clear();
    });
  });
  if (!onDemand) {
    setInterval(() => {
      for (const c of clients) c.end(": idle\n\n");
      clients.clear();
    }, 20_000);
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();
    const url = new URL(req.url ?? "/", "http://x");
    try {
      if (onDemand) {
        // If the RPC hiccups or there's a lot to read, answer from what's indexed so far; later requests carry on.
        await Promise.race([
          indexer.catchUp(2_000).catch((e: Error) => console.error("[indexer]", e.message)),
          new Promise((r) => setTimeout(r, 8_000).unref()),
        ]);
      }
      if (req.method === "GET" && url.pathname === "/api/live") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" });
        res.write(`retry: ${onDemand ? 5000 : 1000}\n`);
        const since = req.headers["last-event-id"];
        if (typeof since === "string" && since) {
          const missed = db
            .prepare("SELECT * FROM events WHERE id > ? AND name != 'sac_transfer' ORDER BY id LIMIT 200")
            .all(since) as Parameters<typeof row>[0][];
          if (missed.length) {
            res.end(missed.map((r) => `id: ${r.id}\ndata: ${toJson(row(r))}\n\n`).join(""));
            return;
          }
        } else {
          // First connection: mark where this client starts, so its reconnects only replay what's newer.
          const id = latestId();
          if (id) res.write(`id: ${id}\n\n`);
        }
        if (onDemand) {
          res.end(": idle\n\n");
          return;
        }
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      const m = /^\/api\/members\/(\d+)$/.exec(url.pathname);
      let out: unknown;
      if (req.method === "GET" && m) {
        out = await cached(`member:${m[1]}`, 1_500, () => member(m[1]));
      } else {
        const h = routes[`${req.method} ${url.pathname}`];
        if (!h) throw new HttpError(404, "not found");
        const body = req.method === "POST" ? await readJson(req) : undefined;
        out = await h(req, url, body);
        if (req.method === "POST") cache.clear();
      }
      send(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      if (e instanceof ColonyError) return send(res, 422, { error: e.message, code: e.code });
      console.error("[api]", (e as Error).stack);
      send(res, 500, { error: (e as Error).message });
    }
  };
}

export function startApi(env: Env, db: Db, indexer: Indexer, relayer: Relayer) {
  const server = createServer(createHandler(env, db, indexer, relayer));
  server.listen(env.port, () => console.log(`[api] http://localhost:${env.port}`));
  return server;
}

function ip(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  return (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0].trim() ?? req.socket.remoteAddress ?? "?";
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(toJson(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 64 * 1024) throw new HttpError(413, "body too large");
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}
