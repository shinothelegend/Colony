// Brings the index snapshot up to date and writes it to the given path. Needs no secrets.
//   node apps/server/src/refresh-snapshot.ts <out.sqlite.gz>
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { TESTNET } from "../../../packages/sdk/src/index.ts";
import { openDb } from "./db.ts";
import { DEPLOY_LEDGER } from "./env.ts";
import { Indexer } from "./indexer.ts";
import { restoreSnapshot } from "./snapshot.ts";

const out = process.argv[2] ?? "colony.sqlite.gz";
const dir = mkdtempSync(join(tmpdir(), "colony-"));
await restoreSnapshot(join(dir, "index.sqlite"), TESTNET.colonyId);
const db = openDb(join(dir, "index.sqlite"));
await new Indexer({ cfg: TESTNET, startLedger: DEPLOY_LEDGER }, db).catchUp();
db.prepare("VACUUM INTO ?").run(join(dir, "copy.sqlite"));
db.close();
writeFileSync(out, gzipSync(readFileSync(join(dir, "copy.sqlite")), { level: 9 }));
console.log(`wrote ${out}, ${statSync(out).size} bytes`);
