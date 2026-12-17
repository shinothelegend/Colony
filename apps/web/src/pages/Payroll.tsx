import { useState } from "react";

import { parseAmount } from "@sdk/format.ts";
import { StreamCan } from "../components/Art.tsx";
import { PageHead } from "../components/Canopy.tsx";
import { Modal, TxLink, useAccount, useNow, xlm } from "../components/ui.tsx";
import { api, useConfig, useLive, usePoll, type MemberView, type StreamRow } from "../lib/api.ts";
import { act, type Account, type Receipt } from "../lib/wallet.ts";
import { ActionDialog } from "./Console.tsx";

const MONTH_MS = 2_592_000_000n;

/** Contract accrual (streams.rs), evaluated at millisecond precision for a smooth counter. */
function accruedMs(rate: bigint, start: bigint, end: bigint, escrow: bigint, nowMs: bigint) {
  const t = nowMs < end * 1000n ? nowMs : end * 1000n;
  if (t <= start * 1000n) return 0n;
  const a = (rate * (t - start * 1000n)) / MONTH_MS;
  return a < escrow ? a : escrow;
}

const statusOf = (s: StreamRow) => (Array.isArray(s.status) ? s.status[0] : String(s.status));

/** Stroops with 7 decimals, the last ones dimmed, so the per-second movement is visible. */
function Ticker({ stroops }: { stroops: bigint }) {
  const full = xlm(stroops, 7);
  return (
    <span className="ticker num">
      {full.slice(0, -4)}
      <span style={{ color: "var(--moss-2)" }}>{full.slice(-4)}</span> <small>XLM</small>
    </span>
  );
}

type GlobalStream = { id: number; sender: number; recipient: number; monthly_rate: string; start: number; end_ts: number; escrow: string; paid: string; status: string; tx: string };

export function Payroll() {
  const acct = useAccount();
  const cfg = useConfig();
  const now = BigInt(useNow(100));
  const all = usePoll<{ streams: GlobalStream[] }>("/api/streams?status=active", 15000);
  useLive((e) => e.name.startsWith("stream_") && all.reload());
  const running = (all.data?.streams ?? []).filter((s) => BigInt(s.end_ts) * 1000n > now);
  const colonyRate = running.reduce((t, s) => t + BigInt(s.monthly_rate), 0n);

  return (
    <div className="wrap console">
      <PageHead>
        <div className="welcome rise">
          <div>
            <div className="eyebrow">Payroll</div>
            <h1 className="h1" style={{ marginTop: 6 }}>Salaries that pay by the second</h1>
            <p className="muted" style={{ margin: "8px 0 0", maxWidth: 640 }}>
              A stream locks the salary in escrow inside the contract and releases it every second. The recipient can collect
              any time; the payer can stop it and get the unearned rest back.
            </p>
          </div>
        </div>
      </PageHead>

      {acct ? <MyStreams acct={acct} now={now} /> : (
        <div className="card card-pad empty rise d1">
          <StreamCan size={88} className="art-bob" />
          <b style={{ color: "var(--ink)" }}>Open an account to pay or receive a salary</b>
          <a className="btn btn-moss" href="/join">Open an account</a>
        </div>
      )}

      <div className="card card-pad rise d3">
        <div className="row-head">
          <div>
            <h2 className="h2">Payroll across the colony</h2>
            <div className="hint">
              {running.length} streams running · <span className="num">{xlm(colonyRate, 0)}</span> XLM a month in total
            </div>
          </div>
          <span className="badge badge-live"><span className="pulse-dot" /> live</span>
        </div>
        {all.error && !all.data && <div className="error-box">{all.error}</div>}
        {all.data && running.length === 0 && <div className="empty">No streams are running right now.</div>}
        {running.length > 0 && (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Stream</th>
                  <th>From → To</th>
                  <th className="r">Per month</th>
                  <th className="r">Earned so far</th>
                  <th className="hide-md">Term</th>
                </tr>
              </thead>
              <tbody>
                {running.slice(0, 15).map((s) => {
                  const acc = accruedMs(BigInt(s.monthly_rate), BigInt(s.start), BigInt(s.end_ts), BigInt(s.escrow), now);
                  const pct = Number(((now - BigInt(s.start) * 1000n) * 1000n) / ((BigInt(s.end_ts) - BigInt(s.start)) * 1000n)) / 10;
                  return (
                    <tr key={s.id}>
                      <td className="mono">#{s.id} <TxLink cfg={cfg} tx={s.tx}>{""}</TxLink></td>
                      <td className="mono">
                        #{s.sender} <span className="stream-glyph" aria-hidden><i /><i /><i /></span> #{s.recipient}
                      </td>
                      <td className="r num">{xlm(s.monthly_rate)}</td>
                      <td className="r"><Ticker stroops={acc} /></td>
                      <td className="hide-md progress-cell">
                        <div className="bar"><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
                        <div className="hint">ends {new Date(s.end_ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function MyStreams({ acct, now }: { acct: Account; now: bigint }) {
  const cfg = useConfig();
  const m = usePoll<MemberView>(`/api/members/${acct.memberId}`, 8000);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState<StreamRow | null>(null);
  useLive((e) => {
    if (e.m1 === acct.memberId || e.m2 === acct.memberId || e.name.startsWith("stream_")) m.reload();
  });
  const view = m.data;
  const xlmId = cfg?.assets.xlm ?? "";
  const streams = (view?.streams ?? []).map((v) => v.stream).filter((s) => statusOf(s) === "Active");
  const out = streams.filter((s) => String(s.from) === acct.memberId);
  const inc = streams.filter((s) => String(s.to) === acct.memberId);
  const acc = (s: StreamRow) => accruedMs(BigInt(s.monthly_rate), BigInt(s.start), BigInt(s.end), BigInt(s.escrow), now);
  const claimable = inc.reduce((t, s) => t + (acc(s) - BigInt(s.paid)), 0n);
  const available = view ? BigInt(view.balances[xlmId] ?? "0") : 0n;

  const run = async (key: string, fn: () => Promise<Receipt>) => {
    setBusy(key);
    setErr(null);
    try {
      setReceipt(await fn());
      m.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="actions rise d1">
        <button className="btn btn-ink" onClick={() => setDialog(true)}>≋ Pay a salary</button>
      </div>
      {receipt && (
        <div className="ok-box flash-in" role="status">
          Done in ledger {receipt.ledger.toLocaleString("en-US")}. <TxLink cfg={cfg} tx={receipt.hash}>view transaction</TxLink>
        </div>
      )}
      {err && <div className="error-box" role="alert">{err}</div>}

      <div className="kpis" style={{ marginTop: 0 }}>
        <div className="card kpi rise d1">
          <span className="eyebrow">Ready to collect</span>
          <b className="kpi-num" style={{ fontSize: 30 }}><Ticker stroops={claimable} /></b>
          <span className="kpi-sub">from {inc.length} incoming stream{inc.length === 1 ? "" : "s"}</span>
        </div>
        <div className="card kpi rise d2">
          <span className="eyebrow">You pay per month</span>
          <b className="kpi-num">{xlm(out.reduce((t, s) => t + BigInt(s.monthly_rate), 0n))}<small> XLM</small></b>
          <span className="kpi-sub">{out.length} outgoing stream{out.length === 1 ? "" : "s"}</span>
        </div>
        <div className="card kpi rise d3">
          <span className="eyebrow">You earn per month</span>
          <b className="kpi-num">{xlm(inc.reduce((t, s) => t + BigInt(s.monthly_rate), 0n))}<small> XLM</small></b>
          <span className="kpi-sub">collected into your balance</span>
        </div>
        <div className="card kpi rise d4">
          <span className="eyebrow">Available balance</span>
          <b className="kpi-num">{xlm(available)}<small> XLM</small></b>
          <span className="kpi-sub">for new streams' escrow</span>
        </div>
      </div>

      <div className="grid-2">
        <div className="card card-pad rise d2">
          <div className="row-head"><h2 className="h2">Getting paid</h2></div>
          {!view ? <div className="skeleton" style={{ height: 100 }} /> : inc.length === 0 ? (
            <div className="empty"><span>No one is streaming to you yet. Share your member number <b className="mono">#{acct.memberId}</b>.</span></div>
          ) : (
            <div className="env-list">
              {inc.map((s) => {
                const a = acc(s);
                return (
                  <div className="env" key={String(s.id)}>
                    <div>
                      <b className="mono">from #{String(s.from)}</b>
                      <div className="hint">{xlm(s.monthly_rate)} XLM/month · stream #{String(s.id)}</div>
                    </div>
                    <div style={{ textAlign: "right" }}><Ticker stroops={a - BigInt(s.paid)} /></div>
                    <div className="bar"><i style={{ width: `${Number((a * 1000n) / BigInt(s.escrow)) / 10}%` }} /></div>
                    <div style={{ gridColumn: "1 / -1" }}>
                      <button className="btn btn-moss" style={{ minHeight: 40 }} disabled={!!busy} onClick={() => run(`tick${s.id}`, () => api<Receipt>("/api/tick", { streamId: String(s.id) }))}>
                        {busy === `tick${s.id}` ? "Collecting…" : "Collect now"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card card-pad rise d3">
          <div className="row-head"><h2 className="h2">Paying</h2></div>
          {!view ? <div className="skeleton" style={{ height: 100 }} /> : out.length === 0 ? (
            <div className="empty">
              You aren't paying anyone.
              <button className="btn btn-pill" onClick={() => setDialog(true)}>Start a salary stream</button>
            </div>
          ) : (
            <div className="env-list">
              {out.map((s) => {
                const a = acc(s);
                return (
                  <div className="env" key={String(s.id)}>
                    <div>
                      <b className="mono">to #{String(s.to)}</b>
                      <div className="hint">
                        {xlm(s.monthly_rate)} XLM/month · until {new Date(Number(s.end) * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}><Ticker stroops={a} /></div>
                    <div className="bar"><i style={{ width: `${Number((a * 1000n) / BigInt(s.escrow)) / 10}%` }} /></div>
                    <div style={{ gridColumn: "1 / -1" }}>
                      <button className="btn btn-pill" disabled={!!busy} onClick={() => setConfirmClose(s)}>Stop and refund the rest</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {dialog && (
        <ActionDialog
          acct={acct}
          onClose={() => setDialog(false)}
          onDone={(r) => {
            setDialog(false);
            setReceipt(r);
            m.reload();
          }}
          dialog={{
            title: "Pay a salary",
            fields: [
              { key: "to", label: "Employee's member number", type: "member", placeholder: "e.g. 42" },
              { key: "rate", label: "Salary per month (XLM)", type: "amount", placeholder: "100" },
              { key: "months", label: "Months (1 to 12)", type: "text", initial: "1" },
            ],
            submit: "Start streaming",
            note: `The whole term is locked in escrow now (salary × months), from your available ${xlm(available)} XLM. A month is 30 days.`,
            build: (v) => {
              const months = Number(v.months);
              if (!Number.isInteger(months) || months < 1 || months > 12) throw new Error("Months must be 1 to 12.");
              return { type: "openStream", to: v.to, asset: xlmId, monthlyRate: parseAmount(v.rate).toString(), months };
            },
          }}
        />
      )}

      {confirmClose && (
        <Modal title={`Stop stream #${String(confirmClose.id)}?`} onClose={() => setConfirmClose(null)}>
          <p style={{ marginTop: 0 }}>
            #{String(confirmClose.to)} keeps what they've earned up to now. The unearned rest of the escrow comes back to your balance.
          </p>
          <button
            className="btn btn-ink btn-lg btn-block"
            disabled={!!busy}
            onClick={() => {
              const s = confirmClose;
              setConfirmClose(null);
              run(`close${s.id}`, () => act(acct, { type: "closeStream", stream: String(s.id) }));
            }}
          >
            {acct.kind === "passkey" ? "Confirm with passkey" : "Stop the stream"}
          </button>
        </Modal>
      )}
    </>
  );
}
