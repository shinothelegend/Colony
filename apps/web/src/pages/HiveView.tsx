import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { PageHead } from "../components/Canopy.tsx";
import { Hive, toCells, type Cell, type HiveHandle } from "../components/Hive.tsx";
import { ago, Copy, describe, short, TxLink, xlm } from "../components/ui.tsx";
import { useConfig, useLive, usePoll, type Ev, type MemberView, type Stats } from "../lib/api.ts";

export function HiveView() {
  const cfg = useConfig();
  const hive = usePoll<{ cells: [number, number, number, number][] }>("/api/hive", 20000);
  const stats = usePoll<Stats>("/api/stats", 8000);
  const [params, setParams] = useSearchParams();
  const selected = params.get("m") ? Number(params.get("m")) : null;
  const [tip, setTip] = useState<{ c: Cell; x: number; y: number } | null>(null);
  const [q, setQ] = useState("");
  const [live, setLive] = useState<Ev[]>([]);
  const handle = useRef<HiveHandle>(null);
  const cells = useMemo(() => (hive.data ? toCells(hive.data.cells) : []), [hive.data]);
  const seeded = cells.filter((c) => c.seeded).length;

  useLive((e) => {
    setLive((l) => [e, ...l].slice(0, 6));
    if (e.name === "member_joined") hive.reload();
  });

  const select = (id: number | null) => {
    if (id === null) setParams({});
    else {
      setParams({ m: String(id) });
      handle.current?.focus(id);
    }
  };

  return (
    <>
    <div className="wrap">
      <PageHead className="hive-zone">
        <div className="welcome rise">
          <div>
            <div className="eyebrow">Every member, one contract</div>
            <h1 className="h1" style={{ marginTop: 6 }}>The hive</h1>
          </div>
          <div className="hive-head-stats">
            <span><b className="num">{stats.data ? Number(stats.data.members).toLocaleString("en-US") : "—"}</b>members</span>
            <span><b className="num">{seeded.toLocaleString("en-US")}</b>seeded</span>
            <span><b className="num">{(cells.length - seeded).toLocaleString("en-US")}</b>organic</span>
          </div>
        </div>
      </PageHead>
    </div>
    <div className="wrap hive-page">
      <div className="hive-stage rise">
        {hive.error && !hive.data ? (
          <div className="hive-empty">Couldn't load the hive: {hive.error}</div>
        ) : !hive.data ? (
          <div className="hive-empty muted">Loading every member…</div>
        ) : (
          <Hive
            cells={cells}
            selected={selected}
            handle={handle}
            onHover={(c, x, y) => setTip(c ? { c, x, y } : null)}
            onPick={(c) => select(c.id)}
          />
        )}
        <div className="hive-legend">
          <span><i style={{ background: "#1F6B43", opacity: 0.55 }} />Seeded · {seeded.toLocaleString("en-US")}</span>
          <span><i style={{ background: "#7CC36E" }} />Organic · {(cells.length - seeded).toLocaleString("en-US")}</span>
          <span><i style={{ background: "#2C9C86" }} />Money moving now</span>
        </div>
      </div>
      {tip && (
        <div className="hive-tip" style={{ left: tip.x, top: tip.y }}>
          <b className="mono">#{tip.c.id}</b> · {tip.c.seeded ? "seeded" : "organic"} · joined {ago(tip.c.joined)}
        </div>
      )}

      <aside className="side">
        <form
          className="card card-pad rise d1"
          style={{ display: "flex", gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d+$/.test(q.trim())) select(Number(q.trim()));
          }}
        >
          <input className="input mono" placeholder="Find member #" inputMode="numeric" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Member number" />
          <button className="btn btn-ink">Go</button>
        </form>

        {selected !== null ? (
          <MemberPanel id={selected} onClose={() => select(null)} />
        ) : (
          <div className="card card-pad rise d2" style={{ display: "grid", gap: 14 }}>
            <h2 className="h2">The hive</h2>
            <p className="muted" style={{ margin: 0, fontSize: 15 }}>
              Each cell is one member of one contract. Member #1 sits in the middle; the comb grows outward as people join.
              Point at a cell to see who it is, or click it to open the account.
            </p>
            <dl className="kv">
              <dt>Members</dt><dd className="num">{stats.data ? Number(stats.data.members).toLocaleString("en-US") : "—"}</dd>
              <dt>Contracts</dt><dd className="num">{stats.data?.contracts ?? "—"}</dd>
              <dt>Transactions indexed</dt><dd className="num">{stats.data?.transactions.toLocaleString("en-US") ?? "—"}</dd>
              <dt>Latest ledger</dt><dd className="num mono">{stats.data?.latestLedger.toLocaleString("en-US") ?? "—"}</dd>
            </dl>
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Just now</div>
              {live.length === 0 ? (
                <div className="hint">Watching for activity…</div>
              ) : (
                <ul className="feed">
                  {live.map((e) => (
                    <li key={e.id} className="flash-in" style={{ gridTemplateColumns: "12px 1fr" }}>
                      <span className={`feed-ico k-${e.name.split("_")[0]}`} />
                      <span className="feed-text" style={{ fontSize: 14 }}>{describe(e, cfg).text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
    </>
  );
}

function MemberPanel({ id, onClose }: { id: number; onClose: () => void }) {
  const cfg = useConfig();
  const m = usePoll<MemberView>(`/api/members/${id}`, 10000, [id]);
  const v = m.data && m.data.member.id === String(id) ? m.data : null;
  return (
    <div className="card card-pad rise" key={id} style={{ display: "grid", gap: 14 }}>
      <div className="row-head" style={{ marginBottom: 0 }}>
        <h2 className="h2 mono">#{id}</h2>
        <button className="btn btn-pill" onClick={onClose} aria-label="Close member">✕</button>
      </div>
      {m.error && !v ? (
        <div className="error-box">{m.error}</div>
      ) : !v ? (
        <div className="skeleton" style={{ height: 180 }} />
      ) : (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <span className={`badge ${v.seeded ? "badge-seeded" : "badge-organic"}`}>{v.seeded ? "Seeded demo member" : "Organic member"}</span>
            <span className="badge badge-status">{v.member.signer[0] === "Passkey" ? "Passkey" : "Ed25519 key"}</span>
          </div>
          <dl className="kv">
            <dt>Balance</dt><dd className="num">{cfg ? xlm(v.balances[cfg.assets.xlm] ?? "0") : "—"} XLM</dd>
            <dt>Envelopes</dt><dd className="num">{v.envelopes.length}</dd>
            <dt>Streams</dt><dd className="num">{v.streamsOut.length} out · {v.streamsIn.length} in</dd>
            <dt>Guardian</dt><dd>{v.member.guardian ? `#${v.member.guardian}` : "none"}</dd>
            <dt>Joined</dt><dd>{ago(Number(v.member.joined_at))} · ledger {v.member.joined_ledger.toLocaleString("en-US")}</dd>
            <dt>Sponsor</dt><dd className="mono">{short(v.member.sponsor)}</dd>
          </dl>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>W-address</div>
            <div className="mono" style={{ fontSize: 12, wordBreak: "break-all" }}>{v.wAddress}</div>
            <div style={{ marginTop: 8 }}><Copy text={v.wAddress} label="Copy" /></div>
          </div>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Recent activity</div>
            {v.activity.length === 0 ? (
              <div className="hint">No activity yet.</div>
            ) : (
              <ul className="feed">
                {v.activity.slice(0, 6).map((e) => {
                  const d = describe(e, cfg);
                  return (
                    <li key={e.id} style={{ gridTemplateColumns: "12px 1fr auto" }}>
                      <span className={`feed-ico k-${e.name.split("_")[0]}`} />
                      <span className="feed-text" style={{ fontSize: 14, whiteSpace: "normal" }}>{d.text}</span>
                      <span className="num" style={{ fontSize: 13 }}>{d.amount ?? ""}</span>
                      <span className="feed-meta"><span className="muted">{ago(e.ts)}</span><TxLink cfg={cfg} tx={e.tx} /></span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
