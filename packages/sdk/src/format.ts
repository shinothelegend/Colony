import { SECONDS_PER_MONTH, STROOPS_PER_UNIT } from "./config.ts";

/** Formats stroops as a decimal string with `decimals` places (truncating, never rounding up). */
export function formatStroops(stroops: bigint, decimals = 7): string {
  const neg = stroops < 0n;
  const abs = neg ? -stroops : stroops;
  const whole = abs / STROOPS_PER_UNIT;
  const frac = (abs % STROOPS_PER_UNIT).toString().padStart(7, "0").slice(0, decimals);
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${w}${decimals > 0 ? "." + frac : ""}`;
}

/** Parses a decimal amount ("12.5") to stroops. Rejects more than 7 decimals. */
export function parseAmount(s: string): bigint {
  const t = s.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(t)) throw new Error("amount must be a number with at most 7 decimals");
  const [w, f = ""] = t.split(".");
  return BigInt(w) * STROOPS_PER_UNIT + BigInt(f.padEnd(7, "0"));
}

/** The contract's accrual formula, for interpolating between ledgers in a UI. */
export function accruedAt(
  s: { monthly_rate: bigint; start: bigint; end: bigint; escrow: bigint },
  nowSeconds: bigint,
): bigint {
  const t = nowSeconds < s.end ? nowSeconds : s.end;
  if (t <= s.start) return 0n;
  const a = (s.monthly_rate * (t - s.start)) / SECONDS_PER_MONTH;
  return a < s.escrow ? a : s.escrow;
}
