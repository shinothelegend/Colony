// Phase 0 spike: read SAC transfer events into a contract over Stellar RPC and recover the member
// id from `to_muxed_id`, as the Colony indexer will.
// Usage: node read-events.mjs <C... colony contract> <C... asset SAC> [ledgers back, default 2000]
import { rpc, scValToNative, nativeToScVal, encodeMuxedContractAddress } from "@stellar/stellar-sdk";

const [colony, sac, back = "2000"] = process.argv.slice(2);
if (!colony || !sac) {
  console.error("usage: node read-events.mjs <colony C...> <asset SAC C...> [ledgers back]");
  process.exit(2);
}
const server = new rpc.Server("https://soroban-testnet.stellar.org");
const { sequence } = await server.getLatestLedger();

const toTopic = nativeToScVal(colony, { type: "address" }).toXDR("base64");
const transferTopic = nativeToScVal("transfer", { type: "symbol" }).toXDR("base64");
const res = await server.getEvents({
  startLedger: Math.max(1, sequence - Number(back)),
  filters: [{ type: "contract", contractIds: [sac], topics: [[transferTopic, "*", toTopic, "**"]] }],
  limit: 100,
});

const rows = res.events.map((e) => {
  const data = scValToNative(e.value);
  const muxId = typeof data === "object" && data !== null && "to_muxed_id" in data ? data.to_muxed_id : null;
  return {
    ledger: e.ledger,
    tx: e.txHash,
    from: scValToNative(e.topic[1]),
    to: scValToNative(e.topic[2]),
    amountStroops: (typeof data === "object" ? data.amount : data).toString(),
    memberId: muxId === null ? null : muxId.toString(),
    wAddress: muxId === null ? null : encodeMuxedContractAddress(colony, muxId.toString()),
  };
});
console.log(JSON.stringify({ latestLedger: sequence, count: rows.length, rows }, null, 2));
