// Allows (or removes) a website as a passkey relying party on the colony contract. Passkeys are bound to
// the site's hostname, and the contract only accepts assertions whose rpIdHash = sha256(hostname) is listed.
//   node --env-file=.env apps/server/src/set-rp.ts colony.example.com          # allow
//   node --env-file=.env apps/server/src/set-rp.ts colony.example.com --remove # disallow
import { xdr } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

import { bytes, Chain } from "../../../packages/sdk/src/index.ts";
import { loadEnv } from "./env.ts";

const host = process.argv[2];
const enabled = !process.argv.includes("--remove");
if (!host || host.includes("/") || host.includes(":")) {
  console.error("usage: set-rp.ts <hostname, e.g. colony.vercel.app> [--remove]");
  process.exit(1);
}

const env = loadEnv();
const hash = createHash("sha256").update(host).digest();
const chain = new Chain(env.cfg);
const sent = await chain.invoke(env.operator, "set_rp", [bytes(hash), xdr.ScVal.scvBool(enabled)]);
console.log(`${enabled ? "allowed" : "removed"} ${host} (rpIdHash ${hash.toString("hex")})`);
console.log(chain.txUrl(sent.hash));
