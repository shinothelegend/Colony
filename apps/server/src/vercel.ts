// The Colony server as one Vercel function (built by scripts/build-vercel.mjs).
// The chain holds the real state. A new instance restores the index snapshot into /tmp, and every request first
// reads the events it's missing, so instances need no shared disk and can come and go.
import type { IncomingMessage, ServerResponse } from "node:http";

import { createHandler } from "./api.ts";
import { openDb } from "./db.ts";
import { loadEnv } from "./env.ts";
import { Indexer } from "./indexer.ts";
import { Relayer } from "./relayer.ts";
import { restoreSnapshot } from "./snapshot.ts";

async function start() {
  process.env.COLONY_DB ??= "/tmp/colony.sqlite";
  const env = loadEnv();
  await restoreSnapshot(env.dbPath, env.cfg.colonyId);
  const db = openDb(env.dbPath);
  const indexer = new Indexer(env, db);
  const relayer = new Relayer(env, db);
  return { indexer, relayer, handle: createHandler(env, db, indexer, relayer, { onDemand: true }) };
}

let ready: ReturnType<typeof start> | null = null;
let crediting = false;

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // The route passes the path along as __p, whatever the function itself is mounted at.
  const url = new URL(req.url ?? "/", "http://x");
  const path = url.searchParams.get("__p");
  if (path !== null) {
    url.searchParams.delete("__p");
    req.url = `/api/${path}${url.search}`;
  }
  let app: Awaited<ReturnType<typeof start>>;
  try {
    app = await (ready ??= start());
  } catch (e) {
    ready = null;
    console.error("[start]", (e as Error).message);
    res.writeHead(503, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: `The Colony server couldn't start: ${(e as Error).message}` }));
    return;
  }
  // Open pages call /api/live every few seconds. Use those calls to credit payments made to W-addresses.
  if (req.url?.startsWith("/api/live") && !crediting) {
    crediting = true;
    try {
      // Does nothing until the index is current, so a credit never gets ahead of its own deposit event.
      await app.relayer.creditPending(app.indexer);
    } finally {
      crediting = false;
    }
  }
  await app.handle(req, res);
}
