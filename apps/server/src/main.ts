// Colony server: event indexer + sponsor relayer + HTTP API.
//   node --env-file=.env apps/server/src/main.ts
import { startApi } from "./api.ts";
import { openDb } from "./db.ts";
import { loadEnv } from "./env.ts";
import { Indexer } from "./indexer.ts";
import { Relayer } from "./relayer.ts";
import { restoreSnapshot } from "./snapshot.ts";

const env = loadEnv();
await restoreSnapshot(env.dbPath, env.cfg.colonyId);
const db = openDb(env.dbPath);
const indexer = new Indexer(env, db);
const relayer = new Relayer(env, db);

console.log(`[colony] ${env.cfg.colonyId} via ${env.cfg.rpcUrl}`);
console.log(`[colony] relayers: ${relayer.pool.map((k) => k.publicKey().slice(0, 8)).join(", ")}; seeder ${env.seederPublic ?? "-"}`);

void indexer.run();
void relayer.creditLoop(indexer);
startApi(env, db, indexer, relayer);

process.on("SIGINT", () => {
  indexer.stop();
  db.close();
  process.exit(0);
});
