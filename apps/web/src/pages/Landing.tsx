import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { CoinSapling, LeafEnvelope, LeafKey } from "../components/Art.tsx";
import { ForestHero } from "../components/ForestHero.tsx";
import { Hive, toCells } from "../components/Hive.tsx";
import { ago, assetName, Count, describe, short, TxLink, useInView, useNow, useReveal, xlm } from "../components/ui.tsx";
import { useConfig, useLive, usePoll, type Ev, type Stats } from "../lib/api.ts";

type HiveResp = { cells: [number, number, number, number][] };
type Growth = { points: { ts: number; members: number; seeded: number }[] };
type Recent = { members: { id: number; ts: number; seeded: boolean; wAddress: string }[] };

export function Landing() {
  const cfg = useConfig();
  const stats = usePoll<Stats>("/api/stats", 5000);
  const hive = usePoll<HiveResp>("/api/hive", 15000);
  const feed = usePoll<{ events: Ev[] }>("/api/feed?limit=12", 20000);
  const growth = usePoll<Growth>("/api/growth", 30000);
  const recent = usePoll<Recent>("/api/members/recent?limit=1", 15000);
  const [live, setLive] = useState<Ev[]>([]);
  useNow(5000);

  useLive((e) => {
    setLive((l) => [e, ...l].slice(0, 12));
    if (e.name === "member_joined") hive.reload();
  });

  const cells = useMemo(() => (hive.data ? toCells(hive.data.cells) : []), [hive.data]);
  const events = useMemo(() => {
    const seen = new Set<string>();
    return [...live, ...(feed.data?.events ?? [])].filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true))).slice(0, 8);
  }, [live, feed.data]);
  const s = stats.data;
  const xlmTvl = s?.tvl.find((t) => cfg && t.asset === cfg.assets.xlm)?.stroops ?? "0";
  const newest = recent.data?.members[0];
  const reveal = useReveal();

  return (
    <>
      <ForestHero members={s ? Number(s.members) : null} />

      <section className="floor">
        <div className="wrap floor-in">
          <div className="floor-copy">
            <h2 className="h-display reveal" ref={reveal}>
              One contract.
              <br />
              Every account.
            </h2>
            <p className="lead">
              Colony is a bank core in a single Soroban contract. Each member is a number inside it, with their own W-address
              anyone can pay. You sign in with a passkey, and the colony pays the network fees.
            </p>
            <div className="floor-stats">
              <div className="floor-stat">
                <b>{s ? <Count value={Number(s.members)} /> : <span className="skeleton">0000</span>}</b>
                <span>{s ? `members, ${s.organicMembers.toLocaleString("en-US")} of them organic` : "members"}</span>
              </div>
              <div className="floor-stat">
                <b>
                  {s ? <Count value={Number(BigInt(xlmTvl) / 100_000n) / 100} format={(n) => n.toLocaleString("en-US", { maximumFractionDigits: 0 })} /> : <span className="skeleton">0000</span>}
                  <small> XLM</small>
                </b>
                <span>held for members, fully backed</span>
              </div>
              <div className="floor-stat">
                <b>{s ? <Count value={s.streamsActive} /> : <span className="skeleton">00</span>}</b>
                <span>{s ? `salary streams running, ${Number(s.streamsOpened).toLocaleString("en-US")} opened in total` : "salary streams running"}</span>
              </div>
              <div className="floor-stat">
                <b>{s ? <span className="num">{s.contracts}</span> : <span className="skeleton">0</span>}</b>
                <span>contract holds every account</span>
              </div>
            </div>
            <p className="disclosure">
              <span className="badge badge-seeded">Seeded</span>{" "}
              {s ? (
                <>
                  <b className="num">{s.seededMembers.toLocaleString("en-US")}</b> of the members are demo accounts we onboarded with a
                  script. They are real on-chain members, sponsored by{" "}
                  {cfg?.seeder ? (
                    <a className="mono" href={`${cfg.explorer}/account/${cfg.seeder}`} target="_blank" rel="noreferrer">
                      {short(cfg.seeder)}
                    </a>
                  ) : (
                    "a separate seeder account"
                  )}
                  , and <b className="num">{s.organicMembers.toLocaleString("en-US")}</b> joined on their own.
                </>
              ) : (
                <span className="skeleton">loading member counts…</span>
              )}
            </p>
          </div>

          <div className="glade">
            <div className="glade-ring">
              <div>
                {hive.error && !hive.data ? (
                  <div className="hive-empty">
                    The Colony server isn't reachable.
                    <br />
                    <span className="muted">{hive.error}</span>
                  </div>
                ) : (
                  <Hive cells={cells} interactive={false} />
                )}
              </div>
            </div>
            <div className="chip chip-a">
              <span className="eyebrow">Members</span>
              <b className="chip-num">{s ? <Count value={Number(s.members)} /> : <span className="skeleton">0000</span>}</b>
            </div>
            <div className="chip chip-b">
              <span className="eyebrow">Held for members</span>
              <b className="chip-num">
                {s ? <Count value={Number(BigInt(xlmTvl) / 10_000n) / 1000} format={(n) => n.toLocaleString("en-US", { maximumFractionDigits: 0 })} /> : "—"}
                <small> XLM</small>
              </b>
            </div>
            {events[0] && (
              <div className="chip chip-c" key={events[0].id}>
                <span className="pulse-dot" />
                <span>{describe(events[0], cfg).text}</span>
                <span className="muted">{ago(events[0].ts)}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="landing-light">
        <Fern className="fern fern-l" />
        <Fern className="fern fern-r" flip />
        <Fern className="fern fern-l2" />
        <section className="wrap split">
          <div className="card card-pad">
            <div className="row-head">
              <h2 className="h2">Live in the colony</h2>
              <span className="badge badge-live">
                <span className="pulse-dot" /> streaming
              </span>
            </div>
            {feed.error && !feed.data && <div className="error-box">{feed.error}</div>}
            <ul className="feed">
              {events.length === 0 && !feed.error && <li className="muted">Waiting for the first event…</li>}
              {events.map((e) => {
                const d = describe(e, cfg);
                return (
                  <li key={e.id} className={live.includes(e) ? "flash-in" : ""}>
                    <span className={`feed-ico k-${e.name.split("_")[0]}`} aria-hidden />
                    <span className="feed-text">{d.text}</span>
                    {d.amount && <span className="num feed-amt">{d.amount}</span>}
                    <span className="feed-meta">
                      <span className="muted">{ago(e.ts)}</span>
                      <TxLink cfg={cfg} tx={e.tx} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="card card-pad chart-card">
            <div className="row-head">
              <h2 className="h2">Membership over time</h2>
              <span className="legend-mini">
                <i style={{ background: "var(--moss)" }} /> all members <i style={{ background: "var(--fern)" }} /> seeded
              </span>
            </div>
            <GrowthChart points={growth.data?.points ?? []} />
            <p className="muted" style={{ fontSize: 14, margin: "12px 0 0" }}>
              Counted from <span className="mono">member_joined</span> events since the contract was deployed.
            </p>
            {stats.data && (
              <dl className="mini-stats">
                <div><dt>Streams running</dt><dd className="num">{stats.data.streamsActive.toLocaleString("en-US")}</dd></div>
                <div><dt>Moved between members</dt><dd className="num">{xlm(stats.data.movedInternally, 0)}<small> XLM</small></dd></div>
                <div><dt>Transactions indexed</dt><dd className="num">{stats.data.transactions.toLocaleString("en-US")}</dd></div>
              </dl>
            )}
          </div>
        </section>

        <section className="wrap waddr">
          <h2 className="h1 reveal" ref={reveal} style={{ maxWidth: 780 }}>
            No account contracts, no trustlines. A member is a number, and their address is the colony's address with that
            number inside it.
          </h2>
          {newest ? (
            <div className="card card-pad waddr-card">
              <div className="muted" style={{ fontSize: 14, marginBottom: 10 }}>
                Newest member <b className="mono">#{newest.id}</b>, joined {ago(newest.ts)}{" "}
                <span className={`badge ${newest.seeded ? "badge-seeded" : "badge-organic"}`}>{newest.seeded ? "Seeded" : "Organic"}</span>
              </div>
              <WAddress w={newest.wAddress} />
              <div className="waddr-legend">
                <span><i style={{ background: "var(--moss)" }} /> the colony contract, the same for everyone</span>
                <span><i style={{ background: "var(--fern)" }} /> the member number, inside the address</span>
              </div>
              <p className="muted" style={{ fontSize: 14, margin: "14px 0 0" }}>
                Any Stellar wallet can pay this address. The asset contract emits the member number with the payment
                (<span className="mono">to_muxed_id</span>) and the colony credits that member.
              </p>
            </div>
          ) : (
            <div className="card card-pad skeleton" style={{ height: 160 }} />
          )}
        </section>

        <section className="wrap features">
          {FEATURES.map(({ t, b, Art }) => (
            <div key={t} className="feature reveal" ref={reveal}>
              <Art className="feature-art" />
              <h3 className="h2">{t}</h3>
              <p className="muted">{b}</p>
            </div>
          ))}
        </section>

        <section className="wrap">
          <div className="cta-band">
            <div className="cta-copy">
              <h2 className="h1">Plant your account in the colony.</h2>
              <p style={{ margin: 0, maxWidth: 30 + "em", color: "rgba(233,245,228,.82)" }}>
                A passkey on this device is all it takes. Your first testnet XLM is on us.
              </p>
              <Link to="/join" className="btn btn-lg cta-btn">
                Open an account
              </Link>
            </div>
            <Sapling />
          </div>
          {cfg && (
            <p className="assets-note">
              Assets: {assetName(cfg, cfg.assets.xlm)} <span className="mono">{short(cfg.assets.xlm)}</span>, {assetName(cfg, cfg.assets.usdc)}{" "}
              <span className="mono">{short(cfg.assets.usdc)}</span>.{" "}
              {s ? `${s.transactions.toLocaleString("en-US")} transactions indexed, ${xlm(s.movedInternally, 0)} XLM moved between members.` : ""}
            </p>
          )}
        </section>
      </div>
    </>
  );
}

const FEATURES = [
  { t: "Passkeys, not seed phrases", b: "Your phone or laptop makes a P-256 key. The contract checks the WebAuthn signature itself on every action.", Art: LeafKey },
  { t: "No fees for members", b: "A relayer submits your signed actions and pays the network fee. Each member gets a daily quota.", Art: CoinSapling },
  { t: "Envelopes and salaries", b: "Set money aside with monthly caps. Pay people by the second with streams that settle on-chain.", Art: LeafEnvelope },
];

/** A sapling that grows when it scrolls into view, then sways. */
function Sapling() {
  const ref = useInView<SVGSVGElement>();
  return (
    <svg ref={ref} className="sapling" viewBox="0 0 220 220" aria-hidden>
      <defs>
        <linearGradient id="sap-l" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d6f09c" />
          <stop offset="1" stopColor="#5db565" />
        </linearGradient>
        <linearGradient id="sap-d" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8ccb5e" />
          <stop offset="1" stopColor="#2a7438" />
        </linearGradient>
      </defs>
      <ellipse cx="110" cy="216" rx="80" ry="12" fill="rgba(8,30,18,.35)" />
      <path className="stem" d="M110 216 C108 180 116 150 108 118 C102 94 112 70 114 46" stroke="#d6f09c" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path className="lf" d="M110 150 C88 128 62 132 54 142 C66 160 94 162 110 150 Z" fill="url(#sap-d)" />
      <path className="lf" d="M109 118 C128 96 156 98 164 106 C154 126 126 130 109 118 Z" fill="url(#sap-l)" />
      <path className="lf" d="M110 86 C92 66 70 68 64 76 C74 92 96 96 110 86 Z" fill="url(#sap-l)" />
      <path className="lf" d="M114 48 C122 28 140 22 148 26 C146 44 130 54 114 48 Z" fill="url(#sap-d)" />
    </svg>
  );
}

export function WAddress({ w }: { w: string }) {
  // 43 bytes in base32: version (8 bits) + contract id (256) + member id (64) + CRC16. Chars 1..52
  // carry the contract, 53..65 the member id, the rest the checksum.
  const a = w.slice(0, 53), b = w.slice(53, 66), c = w.slice(66);
  return (
    <div className="waddr-str mono" aria-label={w}>
      <span style={{ color: "var(--moss)" }}>{a}</span>
      <span style={{ color: "#2f5e12", background: "var(--fern-soft)", borderRadius: 4 }}>{b}</span>
      <span className="muted">{c}</span>
    </div>
  );
}

/** A fern frond: a curling stem with paired leaflets that shrink toward the tip. */
function Fern({ className, flip }: { className: string; flip?: boolean }) {
  const pts: string[] = [];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const x = 40 + t * 160 + Math.sin(t * 2.4) * 30;
    const y = 460 - t * 420;
    const len = 70 * (1 - t) + 12;
    const a = -0.9 + t * 0.5;
    for (const side of [-1, 1]) {
      const ex = x + side * len * Math.cos(a * side), ey = y - len * Math.sin(0.5 + t * 0.4);
      const mx = (x + ex) / 2, my = (y + ey) / 2;
      const w = len * 0.22;
      pts.push(`M${x.toFixed(0)} ${y.toFixed(0)} Q${(mx - w * 0.4).toFixed(0)} ${(my - w).toFixed(0)} ${ex.toFixed(0)} ${ey.toFixed(0)} Q${(mx + w * 0.4).toFixed(0)} ${(my + w).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)}Z`);
    }
  }
  return (
    <svg className={className} viewBox="0 0 260 480" aria-hidden style={flip ? { scale: "-1 1" } : undefined}>
      <path d="M40 470 C 60 360 120 260 150 160 S 200 50 196 40" fill="none" stroke="#3e9b5a" strokeWidth="4" strokeLinecap="round" />
      <path d={pts.join("")} fill="#5db565" />
    </svg>
  );
}

function GrowthChart({ points }: { points: Growth["points"] }) {
  const W = 560, H = 220, P = 6;
  if (points.length < 2)
    return <div className="muted" style={{ height: H, display: "grid", placeItems: "center" }}>{points.length ? "Only one join so far." : "Loading…"}</div>;
  const t0 = points[0].ts, t1 = points[points.length - 1].ts || t0 + 1;
  const max = points[points.length - 1].members;
  const x = (t: number) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - 2 * P);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const line = (k: "members" | "seeded") => points.map((p, i) => `${i ? "L" : "M"}${x(p.ts).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const area = `${line("members")}L${x(t1)},${H - P}L${x(t0)},${H - P}Z`;
  return (
    <div className="chart-wrap">
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${max} members`}>
      <defs>
        <linearGradient id="g-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#8CCB5E" stopOpacity="0.45" />
          <stop offset="1" stopColor="#8CCB5E" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={P} x2={W - P} y1={y(max * f)} y2={y(max * f)} stroke="rgba(14,42,27,.12)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
      ))}
      <path d={area} fill="url(#g-area)" />
      <path d={line("members")} fill="none" stroke="#1F6B43" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={line("seeded")} fill="none" stroke="#8CCB5E" strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
    <span className="chart-max num">{max.toLocaleString("en-US")}</span>
    </div>
  );
}
