import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { Hive, toCells } from "../components/Hive.tsx";
import { ago, assetName, Count, describe, short, TxLink, useNow, xlm } from "../components/ui.tsx";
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

  return (
    <>
      <section className="wrap hero">
        <div className="hero-copy">
          <div className="eyebrow rise">Stellar testnet · Protocol 30 · CAP-84</div>
          <h1 className="h-display rise d1">
            One contract.
            <br />
            <span style={{ color: "var(--moss)" }}>Every account.</span>
          </h1>
          <p className="lead rise d2">
            Colony is a bank core in a single Soroban contract. Each member is a number inside it, with their own W-address
            anyone can pay. Sign in with a passkey; the colony pays the network fees.
          </p>
          <div className="rise d3" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Link to="/join" className="btn btn-moss btn-lg">
              Open an account
            </Link>
            <Link to="/hive" className="btn btn-ghost btn-lg">
              Explore the hive
            </Link>
          </div>
          <p className="disclosure rise d4">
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
                ; <b className="num">{s.organicMembers.toLocaleString("en-US")}</b> joined on their own.
              </>
            ) : (
              <span className="skeleton">loading member counts…</span>
            )}
          </p>
        </div>

        <div className="hero-hive rise d2">
          <div className="hive-frame">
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
      </section>

      <section className="wrap kpis">
        <Kpi label="Members" value={s ? <Count value={Number(s.members)} /> : null} sub={s ? `${s.organicMembers.toLocaleString("en-US")} organic · ${s.seededMembers.toLocaleString("en-US")} seeded` : ""} />
        <Kpi label="Contracts deployed" value={s ? <span className="num">{s.contracts}</span> : null} sub="every account lives in it" />
        <Kpi
          label="Held for members"
          value={s ? <><Count value={Number(BigInt(xlmTvl) / 100_000n) / 100} format={(n) => n.toLocaleString("en-US", { maximumFractionDigits: 0 })} /><small> XLM</small></> : null}
          sub="fully backed: holdings ≥ liabilities"
        />
        <Kpi label="Salary streams running" value={s ? <Count value={s.streamsActive} /> : null} sub={s ? `${Number(s.streamsOpened).toLocaleString("en-US")} opened in total` : ""} />
      </section>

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
        <div className="card card-pad">
          <div className="row-head">
            <h2 className="h2">Membership over time</h2>
            <span className="muted" style={{ fontSize: 14 }}>
              cumulative · moss = seeded
            </span>
          </div>
          <GrowthChart points={growth.data?.points ?? []} />
          <p className="muted" style={{ fontSize: 14, margin: "12px 0 0" }}>
            Counted from <span className="mono">member_joined</span> events since the contract was deployed.
          </p>
        </div>
      </section>

      <section className="wrap waddr">
        <div className="eyebrow">What a member is</div>
        <h2 className="h1" style={{ maxWidth: 760 }}>
          No account contracts, no trustlines. A member is a number, and their address is the colony's address with that
          number inside it.
        </h2>
        {newest ? (
          <div className="card card-pad waddr-card rise">
            <div className="muted" style={{ fontSize: 14, marginBottom: 10 }}>
              Newest member, <b className="mono">#{newest.id}</b> · joined {ago(newest.ts)}{" "}
              <span className={`badge ${newest.seeded ? "badge-seeded" : "badge-organic"}`}>{newest.seeded ? "Seeded" : "Organic"}</span>
            </div>
            <WAddress w={newest.wAddress} />
            <div className="waddr-legend">
              <span><i style={{ background: "var(--moss)" }} /> the colony contract, the same for everyone</span>
              <span><i style={{ background: "var(--amber)" }} /> the member number, inside the address</span>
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
        {[
          ["Passkeys, not seed phrases", "Your phone or laptop makes a P-256 key. The contract checks the WebAuthn signature itself on every action."],
          ["No fees for members", "A relayer submits your signed actions and pays the network fee. Each member gets a daily quota."],
          ["Envelopes and salaries", "Set money aside with monthly caps. Pay people by the second with streams that settle on-chain."],
        ].map(([t, b], i) => (
          <div key={t} className={`feature rise d${i + 1}`}>
            <div className="feature-num mono">0{i + 1}</div>
            <h3 className="h2">{t}</h3>
            <p className="muted">{b}</p>
          </div>
        ))}
      </section>

      <section className="wrap">
        <div className="cta-band">
          <h2 className="h1">Take a cell in the hive.</h2>
          <Link to="/join" className="btn btn-lg cta-btn">
            Open an account in a minute
          </Link>
        </div>
        {cfg && (
          <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
            Assets: {assetName(cfg, cfg.assets.xlm)} <span className="mono">{short(cfg.assets.xlm)}</span> · {assetName(cfg, cfg.assets.usdc)}{" "}
            <span className="mono">{short(cfg.assets.usdc)}</span> · {s ? `${s.transactions.toLocaleString("en-US")} transactions indexed` : ""}
            {s ? ` · ${xlm(s.movedInternally, 0)} XLM moved between members` : ""}
          </p>
        )}
      </section>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub: string }) {
  return (
    <div className="card kpi rise">
      <span className="eyebrow">{label}</span>
      <b className="kpi-num">{value ?? <span className="skeleton">0000</span>}</b>
      <span className="kpi-sub">{sub}</span>
    </div>
  );
}

export function WAddress({ w }: { w: string }) {
  // 43 bytes in base32: version (8 bits) + contract id (256) + member id (64) + CRC16. Chars 1..52
  // carry the contract, 53..65 the member id, the rest the checksum.
  const a = w.slice(0, 53), b = w.slice(53, 66), c = w.slice(66);
  return (
    <div className="waddr-str mono" aria-label={w}>
      <span style={{ color: "var(--moss)" }}>{a}</span>
      <span style={{ color: "#9a5f10", background: "var(--amber-soft)", borderRadius: 4 }}>{b}</span>
      <span className="muted">{c}</span>
    </div>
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
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label={`${max} members`}>
      <defs>
        <linearGradient id="g-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#E8A13C" stopOpacity="0.35" />
          <stop offset="1" stopColor="#E8A13C" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={P} x2={W - P} y1={y(max * f)} y2={y(max * f)} stroke="rgba(20,18,16,.08)" strokeDasharray="3 5" />
      ))}
      <path d={area} fill="url(#g-area)" />
      <path d={line("seeded")} fill="none" stroke="#1E5B3E" strokeWidth="2" className="draw" />
      <path d={line("members")} fill="none" stroke="#C4552F" strokeWidth="2.5" className="draw" />
      <text x={W - P} y={y(max) - 8 < 14 ? 14 : y(max) - 8} textAnchor="end" fontSize="13" fill="#141210" fontWeight="600">
        {max.toLocaleString("en-US")}
      </text>
    </svg>
  );
}
