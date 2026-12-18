import { useEffect, useRef, useState } from "react";

export type Ev = {
  id: string;
  ledger: number;
  ts: number;
  tx: string;
  name: string;
  m1: string | null;
  m2: string | null;
  data: Record<string, unknown>;
};

export type Stats = {
  contracts: number;
  members: string;
  membersIndexed: number;
  seededMembers: number;
  organicMembers: number;
  streamsOpened: string;
  streamsActive: number;
  transactions: number;
  movedInternally: string;
  tvl: { asset: string; stroops: string }[];
  latestLedger: number;
};

export type Config = {
  colonyId: string;
  networkPassphrase: string;
  explorer: string;
  assets: { xlm: string; usdc: string };
  seeder: string | null;
  relayers: string[];
  faucetStroops: string;
};

export type StreamRow = {
  id: string;
  from: string;
  to: string;
  asset: string;
  monthly_rate: string;
  start: string;
  end: string;
  escrow: string;
  paid: string;
  status: [string] | string;
};

export type Envelope = {
  id: number;
  name: string;
  asset: string;
  balance: string;
  monthly_cap: string;
  window: number;
  spent: string;
};

export type MemberView = {
  member: {
    id: string;
    signer: [string, string];
    guardian: string | null;
    nonce: string;
    joined_at: string;
    joined_ledger: number;
    sponsor: string;
    envelope_count: number;
  };
  wAddress: string;
  seeded: boolean | null;
  balances: Record<string, string>;
  envelopes: Envelope[];
  streamsOut: string[];
  streamsIn: string[];
  /** The contract's `stream` view: the stream plus accrual at the simulated ledger time. */
  streams: { stream: StreamRow; now: string; accrued: string; claimable: string }[];
  quota: { used: number; perDay: number };
  faucetUsed: boolean;
  /** Members that named this member their guardian. */
  wards: string[];
  activity: Ev[];
};

export class ApiError extends Error {
  status: number;
  code: number | null;
  constructor(message: string, status: number, code: number | null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Plain-language messages for contract errors a member can hit. */
const FRIENDLY: Record<string, string> = {
  InsufficientBalance: "Not enough money in this account.",
  EnvelopeCapExceeded: "That would go over this envelope's monthly cap.",
  MemberNotFound: "There is no member with that number.",
  QuotaExceeded: "Daily limit of sponsored actions reached. It resets at midnight UTC.",
  SelfPayment: "You can't pay yourself.",
  MemoTooLong: "The note is too long (64 characters at most).",
  InvalidAmount: "Enter an amount above zero.",
  SignerTaken: "This key already belongs to a member.",
  BadNonce: "Another action went through first. Try again.",
  IntentExpired: "The signature expired. Try again.",
  TooManyEnvelopes: "16 envelopes is the most one account can have.",
  TooManyStreams: "That account has the maximum of 16 open streams.",
  InvalidStream: "Check the stream: a rate above zero and 1 to 12 months.",
  InvalidPasskey: "The passkey signature was not accepted.",
  NotAuthorized: "That key can't act for this account.",
  InvalidName: "Names are 1 to 32 characters.",
};

/**
 * Where the Colony server lives:
 * - VITE_API_URL: its origin, fixed at build time (e.g. a Render service);
 * - VITE_API_POINTER: a URL whose text is that origin, read once when the page loads. Used when the server sits
 *   behind a tunnel whose address changes on restart: the operator updates the pointer, no rebuild needed;
 * - neither (development): same origin, and Vite proxies /api to localhost:8787.
 */
const trim = (u: string) => u.trim().replace(/\/+$/, "");
let base: Promise<string> | null = null;
function apiBase(): Promise<string> {
  if (base) return base;
  const fixed = import.meta.env.VITE_API_URL;
  const pointer = import.meta.env.VITE_API_POINTER;
  base = fixed
    ? Promise.resolve(trim(fixed))
    : pointer
      ? fetch(`${pointer}${pointer.includes("?") ? "&" : "?"}t=${Date.now()}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
          .then(trim)
          .catch(() => {
            base = null; // try again on the next call
            throw new ApiError("Couldn't find the Colony server's address. Try again in a moment.", 0, null);
          })
      : Promise.resolve("");
  return base;
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch((await apiBase()) + path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let j: unknown;
  try {
    j = await r.json();
  } catch {
    throw new ApiError(`The Colony server answered ${r.status}. Is it running?`, r.status, null);
  }
  if (!r.ok) {
    const e = j as { error?: string; code?: number };
    const msg = e.error ?? `HTTP ${r.status}`;
    const plain = /Error\(Crypto/.test(msg) ? "The signature doesn't match this account's key." : FRIENDLY[msg] ?? msg;
    throw new ApiError(plain, r.status, e.code ?? null);
  }
  return j as T;
}

/** Polls `path` every `ms`; keeps the last good value and the last error. */
export function usePoll<T>(path: string | null, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const load = () =>
      api<T>(path)
        .then((d) => {
          if (alive) {
            setData(d);
            setError(null);
          }
        })
        .catch((e: Error) => alive && setError(e.message));
    load();
    const t = setInterval(load, ms);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ms, tick, ...deps]);
  return { data, error, reload: () => setTick((n) => n + 1) };
}

type Listener = (e: Ev) => void;
const listeners = new Set<Listener>();
let source: EventSource | null = null;

let connecting = false;
async function ensureSource() {
  if (source || connecting) return;
  connecting = true;
  try {
    source = new EventSource(`${await apiBase()}/api/live`);
  } catch {
    return; // polling still keeps every page current
  } finally {
    connecting = false;
  }
  source.onmessage = (m) => {
    try {
      const e = JSON.parse(m.data) as Ev;
      for (const l of listeners) l(e);
    } catch {
      /* ignore malformed frames */
    }
  };
}

/** Subscribes to colony events as the indexer sees them. */
export function useLive(fn: Listener) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    void ensureSource();
    const l: Listener = (e) => ref.current(e);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

let configPromise: Promise<Config> | null = null;
export function getConfig(): Promise<Config> {
  configPromise ??= api<Config>("/api/config").catch((e) => {
    configPromise = null;
    throw e;
  });
  return configPromise;
}

export function useConfig() {
  const [cfg, setCfg] = useState<Config | null>(null);
  useEffect(() => {
    getConfig().then(setCfg, () => undefined);
  }, []);
  return cfg;
}
