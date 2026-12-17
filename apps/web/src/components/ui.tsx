import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { formatStroops } from "@sdk/format.ts";
import { usePoll, useConfig, type Config, type Ev } from "../lib/api.ts";
import { loadAccount, type Account } from "../lib/wallet.ts";
import { ForestWipe } from "./ForestWipe.tsx";

export const short = (s: string, a = 6, b = 4) => (s.length > a + b + 1 ? `${s.slice(0, a)}…${b > 0 ? s.slice(-b) : ""}` : s);

export function xlm(stroops: string | bigint | number | undefined | null, dp = 2) {
  if (stroops === undefined || stroops === null) return "—";
  return formatStroops(BigInt(stroops), dp);
}

export function assetName(cfg: Config | null, asset: string) {
  if (!cfg) return "";
  if (asset === cfg.assets.xlm) return "XLM";
  if (asset === cfg.assets.usdc) return "USDC";
  return short(asset);
}

export function ago(ts: number) {
  const s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function useAccount(): Account | null {
  const [a, setA] = useState<Account | null>(() => loadAccount());
  useEffect(() => {
    const on = () => setA(loadAccount());
    window.addEventListener("colony:account", on);
    window.addEventListener("storage", on);
    return () => {
      window.removeEventListener("colony:account", on);
      window.removeEventListener("storage", on);
    };
  }, []);
  return a;
}

/** Re-renders every `ms` (for live clocks and counters). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** A ref that adds `in` to its element once it scrolls into view (for grow-in entrances). */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add("in");
          io.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/**
 * One observer for every grow-in element on the page; it is never torn down. It watches each
 * element's parent, because a fully clipped element (clip-path) never counts as intersecting.
 */
let revealer: IntersectionObserver | null = null;
const waiting = new Map<Element, Set<Element>>();
function reveal(el: Element | null) {
  const host = el?.parentElement;
  if (!el || !host || el.classList.contains("in")) return;
  revealer ??= new IntersectionObserver(
    (es) => {
      for (const e of es)
        if (e.isIntersecting) {
          waiting.get(e.target)?.forEach((c) => c.classList.add("in"));
          waiting.delete(e.target);
          revealer?.unobserve(e.target);
        }
    },
    { threshold: 0, rootMargin: "0px 0px -12% 0px" },
  );
  const set = waiting.get(host) ?? new Set<Element>();
  set.add(el);
  waiting.set(host, set);
  revealer.observe(host);
}

/** A callback ref: the element gets `in` when it first scrolls into view. */
export function useReveal() {
  return reveal;
}

/** A number that eases to its new value. */
export function Count({ value, format = (n: number) => Math.round(n).toLocaleString("en-US") }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const a = from.current;
    if (reduced || a === value) {
      setShown(value);
      from.current = value;
      return;
    }
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      from.current = v;
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  return <span className="num">{format(shown)}</span>;
}

/** Big money figure with small decimals, Mercury-style. */
export function Money({ stroops, unit = "XLM", size = 48 }: { stroops: string | bigint; unit?: string; size?: number }) {
  const [whole, frac] = formatStroops(BigInt(stroops), 2).split(".");
  return (
    <span className="num" style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1 }}>
      {whole}
      <span style={{ fontSize: size * 0.5, letterSpacing: "-0.01em" }}>.{frac}</span>
      <span style={{ fontSize: size * 0.32, marginLeft: 8, letterSpacing: 0, fontWeight: 600, opacity: 0.7 }}>{unit}</span>
    </span>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
      <defs>
        <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f8c55" />
          <stop offset="1" stopColor="#0e3b24" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#logo-g)" />
      <path d="M16 6l8.66 5v10L16 26l-8.66-5V11z" fill="none" stroke="#d6f09c" strokeWidth="2.2" strokeLinejoin="round" />
      <path className="logo-leaf" d="M16 21c0-4 1-6.6 4.4-8.4-.4 3.6-1.8 6.4-4.4 8.4zm0 0c-.2-2.6-1.2-4.4-3.6-5.4.2 2.4 1.4 4.2 3.6 5.4z" fill="#8ccb5e" />
    </svg>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  const acct = useAccount();
  const loc = useLocation();
  const health = usePoll<{ ok: boolean; latestLedger: number; catchingUp: boolean }>("/api/health", 10_000);
  const [overHero, setOverHero] = useState(false);
  useEffect(() => {
    const on = () => {
      setScrolled(window.scrollY > 8);
      setOverHero(window.location.pathname === "/" && window.scrollY < window.innerHeight * 1.2);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setOverHero(loc.pathname === "/");
  }, [loc.pathname]);
  // The active link's pill slides to wherever the current page's link is.
  const links = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const a = links.current?.querySelector<HTMLElement>("a.active");
      setInd(a ? { x: a.offsetLeft, w: a.offsetWidth } : null);
    };
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [loc.pathname]);
  const cfg = useConfig();
  const live = health.data && !health.error;
  return (
    <>
      <a href="#main" className="sr-skip" style={{ position: "absolute", left: -9999 }}>Skip to content</a>
      <header className={`nav ${scrolled ? "scrolled" : ""} ${overHero ? "over-hero" : ""}`}>
        <div className="wrap nav-in">
          <Link to="/" className="brand" aria-label="Colony home">
            <Logo />
            <span>Colony</span>
          </Link>
          <nav className="nav-links" aria-label="Main" ref={links}>
            <i className="nav-ind" aria-hidden style={ind ? { width: ind.w, transform: `translateX(${ind.x}px)` } : { width: 0, opacity: 0 }} />
            <NavLink to="/hive">Hive</NavLink>
            <NavLink to="/app">Console</NavLink>
            <NavLink to="/payroll">Payroll</NavLink>
          </nav>
          <div className="nav-right">
            <span className="net-pill" title={live ? `Ledger ${health.data?.latestLedger}` : health.error ?? "connecting"}>
              <span className={`dot ${health.error ? "bad" : ""}`} />
              <span className="net-label">{health.error ? "Offline" : "Testnet"}</span>
            </span>
            {acct ? (
              <Link to="/app" className="btn btn-pill hide-sm">
                <span className="mono">#{acct.memberId}</span>
              </Link>
            ) : (
              <Link to="/join" className="btn btn-moss hide-sm" style={{ minHeight: 40 }}>
                Open account
              </Link>
            )}
          </div>
        </div>
      </header>
      <ForestWipe />
      <main id="main" key={loc.pathname} className="page">
        {children}
      </main>
      <footer className="footer">
        <div className="wrap footer-in">
          <span>
            Colony runs on Stellar <b>testnet</b>. Testnet money has no value. Not a bank; a hackathon build.
          </span>
          {cfg && (
            <a className="mono" href={`${cfg.explorer}/contract/${cfg.colonyId}`} target="_blank" rel="noreferrer">
              contract {short(cfg.colonyId, 8, 6)} ↗
            </a>
          )}
        </div>
      </footer>
    </>
  );
}

/** One plain sentence per colony event. */
export function describe(e: Ev, cfg: Config | null, me?: string): { text: string; amount?: string; sign?: 1 | -1 } {
  const d = e.data as Record<string, string | number | boolean | unknown[] | null>;
  const who = (id: string | null | undefined) => (me && id === me ? "you" : `#${id}`);
  const a = (k = "amount") => xlm(d[k] as string);
  const asset = d.asset ? assetName(cfg, String(d.asset)) : "XLM";
  switch (e.name) {
    case "member_joined":
      return { text: `${who(e.m1)} joined the colony` };
    case "deposited":
      return { text: `${who(e.m1)} received a deposit`, amount: `${a()} ${asset}`, sign: 1 };
    case "external_credited":
      return { text: `${who(e.m1)} was paid at their W-address`, amount: `${a()} ${asset}`, sign: 1 };
    case "withdrawn":
      return { text: `${who(e.m1)} withdrew to ${short(String(d.to ?? ""))}`, amount: `${a()} ${asset}`, sign: -1 };
    case "transferred":
      return {
        text: `${who(e.m1)} paid ${who(e.m2)}${d.memo ? ` · “${d.memo}”` : ""}`,
        amount: `${a()} ${asset}`,
        sign: me ? (e.m2 === me ? 1 : -1) : undefined,
      };
    case "envelope_created":
      return { text: `${who(e.m1)} made an envelope “${d.name}”` };
    case "envelope_moved": {
      const n = BigInt(String(d.amount ?? 0));
      return { text: `${who(e.m1)} ${n >= 0n ? "filled" : "emptied"} an envelope`, amount: `${xlm(n < 0n ? -n : n)} ${asset}` };
    }
    case "envelope_cap_set":
      return { text: `${who(e.m1)} set an envelope cap`, amount: `${a("monthly_cap")} ${asset}` };
    case "envelope_spent": {
      const p = d.payee as unknown[] | undefined;
      const to = p && p[0] === "Member" ? who(String(p[1])) : p ? short(String(p[1])) : "?";
      return { text: `${who(e.m1)} paid ${to} from an envelope${d.memo ? ` · “${d.memo}”` : ""}`, amount: `${a()} ${asset}`, sign: me ? (e.m1 === me ? -1 : 1) : undefined };
    }
    case "stream_opened":
      return { text: `Stream #${e.m1}: #${d.from} pays #${d.to} ${xlm(d.monthly_rate as string)} ${asset}/month` };
    case "stream_ticked":
      return { text: `Stream #${e.m1} paid out to #${d.to}`, amount: `${a()} ${asset}` };
    case "stream_closed":
      return { text: `Stream #${e.m1} ${d.completed ? "completed" : "was closed"}`, amount: `${xlm(d.paid as string)} paid` };
    case "guardian_set":
      return { text: `${who(e.m1)} ${d.guardian ? `named #${d.guardian} guardian` : "removed their guardian"}` };
    case "signer_rotated":
      return { text: `${who(e.m1)} rotated their key` };
    default:
      return { text: e.name.replace(/_/g, " ") };
  }
}

export function TxLink({ cfg, tx, children }: { cfg: Config | null; tx: string; children?: ReactNode }) {
  if (!cfg) return <span className="mono">{short(tx, 6, 0)}</span>;
  return (
    <a className="mono" href={`${cfg.explorer}/tx/${tx}`} target="_blank" rel="noreferrer" style={{ color: "var(--ink-3)", fontSize: 13 }}>
      {children ?? short(tx, 6, 0)} ↗
    </a>
  );
}

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn btn-pill"
      onClick={() => {
        navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        });
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 20 }}>
          <h2 className="h2">{title}</h2>
          <button className="btn btn-pill" style={{ marginLeft: "auto", minWidth: 44 }} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
