// A ready-made copy of the index. Testnet RPC keeps about seven days of events, so a server that starts with no
// database can't rebuild the colony's early history; it starts from this copy and reads on from there.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { TESTNET } from "../../../packages/sdk/src/index.ts";

/** Refreshed hourly by .github/workflows/snapshot.yml. */
const LATEST = "https://github.com/shinothelegend/Colony/releases/download/index-snapshot/colony.sqlite.gz";
const SHIPPED = [new URL("../snapshot/colony.sqlite.gz", import.meta.url), new URL("./colony.sqlite.gz", import.meta.url)];

async function latest(): Promise<Buffer | null> {
  try {
    const r = await fetch(LATEST, { signal: AbortSignal.timeout(5_000) });
    return r.ok ? gunzipSync(Buffer.from(await r.arrayBuffer())) : null;
  } catch {
    return null;
  }
}

/** Creates the database from the newest snapshot it can get, if there is no database yet. */
export async function restoreSnapshot(dbPath: string, colonyId: string): Promise<void> {
  if (existsSync(dbPath) || colonyId !== TESTNET.colonyId) return; // the copy is of the deployed colony only
  let data = await latest();
  const from = data ? "the latest published copy" : "the shipped copy";
  if (!data) {
    const file = SHIPPED.find((u) => existsSync(u));
    if (!file) return;
    data = gunzipSync(readFileSync(file));
  }
  writeFileSync(`${dbPath}.tmp`, data);
  renameSync(`${dbPath}.tmp`, dbPath);
  console.log(`[colony] index restored from ${from}`);
}
