// Phase 0 spike: W-strkey (CAP-84 muxed contract address) encode/decode.
// Usage: node w-address.mjs <C... contract> <member id> [<W... to decode>]
//
// Checks three encoders agree: the JS SDK helper, StrKey.encodeMuxedContract over raw bytes, and a
// hand-rolled encoder written from the CAP-84 text (version byte 22<<3, payload = 32-byte contract
// id ++ u64 big-endian id, CRC16-XModem little-endian, RFC4648 base32 without padding).
import { StrKey, encodeMuxedContractAddress, extractBaseAddress, Address } from "@stellar/stellar-sdk";

const [contract, idArg, toDecode] = process.argv.slice(2);
if (!contract || !idArg) {
  console.error("usage: node w-address.mjs <C...> <member id> [<W...>]");
  process.exit(2);
}
const id = BigInt(idArg);

function crc16xmodem(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
function base32(bytes) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, val = 0, out = "";
  for (const b of bytes) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += A[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += A[(val << (5 - bits)) & 31];
  return out;
}
function handRolledW(contractStrkey, muxId) {
  const cid = StrKey.decodeContract(contractStrkey);
  const payload = new Uint8Array(40);
  payload.set(cid, 0);
  new DataView(payload.buffer).setBigUint64(32, muxId, false); // big-endian
  const body = new Uint8Array(41);
  body[0] = 22 << 3; // 0xb0, STRKEY_MUXED_CONTRACT
  body.set(payload, 1);
  const crc = crc16xmodem(body);
  const full = new Uint8Array(43);
  full.set(body);
  full[41] = crc & 0xff; full[42] = crc >> 8; // little-endian checksum
  return base32(full);
}

const viaHelper = encodeMuxedContractAddress(contract, id.toString());
const raw = new Uint8Array(40);
raw.set(StrKey.decodeContract(contract), 0);
new DataView(raw.buffer).setBigUint64(32, id, false);
const viaRaw = StrKey.encodeMuxedContract(raw);
const viaHand = handRolledW(contract, id);

const w = viaHelper;
const decoded = StrKey.decodeMuxedContract(toDecode ?? w);
const decodedId = new DataView(decoded.buffer, decoded.byteOffset).getBigUint64(32, false);
const decodedBase = StrKey.encodeContract(decoded.slice(0, 32));
const scAddr = new Address(w).toScAddress();

console.log(JSON.stringify({
  contract,
  id: id.toString(),
  w,
  agree: viaHelper === viaRaw && viaRaw === viaHand,
  viaHelper, viaRaw, viaHand,
  valid: StrKey.isValidMuxedContract(w),
  length: w.length,
  decodedFrom: toDecode ?? w,
  decodedBase,
  decodedId: decodedId.toString(),
  extractBase: extractBaseAddress(w),
  scAddressType: scAddr.type,
  scAddressMuxId: scAddr.muxedContract?.id?.toString(),
}, null, 2));
