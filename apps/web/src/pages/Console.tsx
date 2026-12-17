import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { Acorn, LeafEnvelope } from "../components/Art.tsx";
import { PageHead } from "../components/Canopy.tsx";
import { parseAmount } from "@sdk/format.ts";
import type { ActionJson } from "@sdk/encode.ts";
import { ago, Copy, describe, Modal, Money, short, TxLink, useAccount, xlm } from "../components/ui.tsx";
import { api, useConfig, useLive, usePoll, type Config, type Envelope, type MemberView } from "../lib/api.ts";
import { act, forgetAccount, type Account, type Receipt } from "../lib/wallet.ts";

/** The contract's month window: year * 12 + month (0-based), UTC. */
export const monthIndex = (d = new Date()) => d.getUTCFullYear() * 12 + d.getUTCMonth();

export function NoAccount({ what }: { what: string }) {
  return (
    <div className="wrap" style={{ paddingTop: 40 }}>
      <PageHead>
      <div className="card card-pad empty rise" style={{ maxWidth: 560, margin: "0 auto", padding: 48 }}>
        <Acorn size={88} className="art-bob" />
        <h1 className="h2" style={{ color: "var(--ink)" }}>No account in this browser</h1>
        <p style={{ margin: 0 }}>Open an account or sign in with your passkey to see {what}.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <Link to="/join" className="btn btn-moss">Open an account</Link>
          <Link to="/hive" className="btn btn-ghost">Explore the hive</Link>
        </div>
      </div>
      </PageHead>
    </div>
  );
}

type Field = { key: string; label: string; hint?: string; placeholder?: string; type?: "amount" | "member" | "text" | "address"; initial?: string };
type Dialog = { title: string; fields: Field[]; submit: string; build: (v: Record<string, string>) => ActionJson; note?: string };

export function ActionDialog({
  acct,
  dialog,
  onClose,
  onDone,
  account,
}: {
  acct: Account;
  dialog: Dialog;
  onClose: () => void;
  onDone: (r: Receipt) => void;
  account?: string;
}) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(dialog.fields.map((f) => [f.key, f.initial ?? ""])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      for (const f of dialog.fields) {
        if (f.type === "amount") parseAmount(v[f.key] ?? "");
        if (f.type === "member" && !/^\d+$/.test(v[f.key] ?? "")) throw new Error(`${f.label}: enter a member number`);
      }
      const r = await act(acct, dialog.build(v), account);
      onDone(r);
    } catch (e) {
      const m = (e as Error).message;
      setErr(/NotAllowedError/i.test(m) ? "The passkey prompt was closed." : m);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={dialog.title} onClose={onClose}>
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        {dialog.fields.map((f, i) => (
          <label key={f.key} className="field">
            {f.label}
            <input
              className={`input ${f.type === "address" || f.type === "member" ? "mono" : ""}`}
              autoFocus={i === 0}
              inputMode={f.type === "amount" ? "decimal" : f.type === "member" ? "numeric" : "text"}
              placeholder={f.placeholder}
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
            />
            {f.hint && <span className="hint">{f.hint}</span>}
          </label>
        ))}
        {dialog.note && <p className="hint" style={{ margin: 0 }}>{dialog.note}</p>}
        {err && <div className="error-box" role="alert">{err}</div>}
        <button className="btn btn-moss btn-lg btn-block" disabled={busy}>
          {busy ? (acct.kind === "passkey" ? "Confirm with your passkey…" : "Signing and sending…") : dialog.submit}
        </button>
        <p className="hint" style={{ margin: 0, textAlign: "center" }}>
          {account && account !== acct.memberId ? `For #${account}, as their guardian · ` : ""}Signed{" "}
          {acct.kind === "passkey" ? "with your passkey" : "with this browser's demo key"} · network fee paid by the colony
        </p>
      </form>
    </Modal>
  );
}

export function Console() {
  const acct = useAccount();
  if (!acct) return <NoAccount what="your balances" />;
  return <ConsoleFor acct={acct} />;
}

function ConsoleFor({ acct }: { acct: Account }) {
  const cfg = useConfig();
  const m = usePoll<MemberView>(`/api/members/${acct.memberId}`, 6000);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [actingFor, setActingFor] = useState<string | undefined>(undefined);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useLive((e) => {
    if (e.m1 === acct.memberId || e.m2 === acct.memberId) m.reload();
  });

  const xlmId = cfg?.assets.xlm ?? "";
  const view = m.data;
  const available = view ? BigInt(view.balances[xlmId] ?? "0") : 0n;
  const envTotal = view ? view.envelopes.filter((e) => e.asset === xlmId).reduce((s, e) => s + BigInt(e.balance), 0n) : 0n;
  const usdc = view && cfg ? BigInt(view.balances[cfg.assets.usdc] ?? "0") : 0n;

  const done = (r: Receipt) => {
    setDialog(null);
    setReceipt(r);
    m.reload();
  };

  const open = {
    send: (): Dialog => ({
      title: "Send to a member",
      fields: [
        { key: "to", label: "Member number", placeholder: "e.g. 42", type: "member" },
        { key: "amount", label: "Amount (XLM)", placeholder: "0.00", type: "amount", hint: `Available: ${xlm(available)} XLM` },
        { key: "memo", label: "Note", placeholder: "optional, up to 64 characters", type: "text" },
      ],
      submit: "Send",
      build: (v) => ({ type: "transfer", to: v.to, asset: xlmId, amount: parseAmount(v.amount).toString(), memo: v.memo.trim() }),
      note: "Moves money inside the contract. It settles in one ledger (about 5 seconds).",
    }),
    withdraw: (): Dialog => ({
      title: "Withdraw to a Stellar address",
      fields: [
        { key: "to", label: "Destination (G… or C… address)", placeholder: "G…", type: "address" },
        { key: "amount", label: "Amount (XLM)", placeholder: "0.00", type: "amount", hint: `Available: ${xlm(available)} XLM` },
      ],
      submit: "Withdraw",
      build: (v) => ({ type: "withdraw", asset: xlmId, amount: parseAmount(v.amount).toString(), to: v.to.trim() }),
    }),
    envelope: (): Dialog => ({
      title: "New envelope",
      fields: [
        { key: "name", label: "Name", placeholder: "Groceries", type: "text" },
        { key: "cap", label: "Monthly spending cap (XLM)", placeholder: "50", type: "amount", hint: "Spending from this envelope stops at the cap until next month." },
      ],
      submit: "Create envelope",
      build: (v) => ({ type: "createEnvelope", name: v.name.trim(), asset: xlmId, monthlyCap: parseAmount(v.cap).toString() }),
    }),
    fund: (e: Envelope): Dialog => ({
      title: `Fill “${e.name}”`,
      fields: [{ key: "amount", label: "Amount to move in (XLM)", type: "amount", placeholder: "0.00", hint: `Available: ${xlm(available)} XLM` }],
      submit: "Move into envelope",
      build: (v) => ({ type: "fundEnvelope", envelope: e.id, amount: parseAmount(v.amount).toString() }),
    }),
    drain: (e: Envelope): Dialog => ({
      title: `Empty “${e.name}”`,
      fields: [{ key: "amount", label: "Amount to move out (XLM)", type: "amount", initial: xlm(e.balance, 7).replace(/,/g, ""), hint: `In envelope: ${xlm(e.balance)} XLM` }],
      submit: "Move back to balance",
      build: (v) => ({ type: "drainEnvelope", envelope: e.id, amount: parseAmount(v.amount).toString() }),
    }),
    spend: (e: Envelope): Dialog => ({
      title: `Pay from “${e.name}”`,
      fields: [
        { key: "to", label: "Member number", type: "member", placeholder: "e.g. 42" },
        { key: "amount", label: "Amount (XLM)", type: "amount", placeholder: "0.00", hint: `In envelope: ${xlm(e.balance)} XLM · left this month: ${xlm(capLeft(e))} XLM` },
        { key: "memo", label: "Note", type: "text", placeholder: "optional" },
      ],
      submit: "Pay",
      build: (v) => ({ type: "spendEnvelope", envelope: e.id, payee: { member: v.to }, amount: parseAmount(v.amount).toString(), memo: v.memo.trim() }),
    }),
    cap: (e: Envelope): Dialog => ({
      title: `Cap for “${e.name}”`,
      fields: [{ key: "amount", label: "Monthly cap (XLM)", type: "amount", initial: xlm(e.monthly_cap, 7).replace(/,/g, "") }],
      submit: "Set cap",
      build: (v) => ({ type: "setEnvelopeCap", envelope: e.id, amount: parseAmount(v.amount).toString() }),
    }),
    guardian: (): Dialog => ({
      title: "Family guardian",
      fields: [{ key: "g", label: "Guardian's member number", type: "text", placeholder: "leave empty to remove", initial: view?.member.guardian ?? "" }],
      submit: "Save guardian",
      build: (v) => ({ type: "setGuardian", guardian: v.g.trim() === "" ? null : v.g.trim() }),
      note: "A guardian can act for this account (send, envelopes, streams) with their own key: useful for a child's or parent's account. Only you can change the guardian or your key.",
    }),
  };

  const faucet = async () => {
    setFaucetBusy(true);
    setErr(null);
    try {
      const r = await api<Receipt>("/api/faucet", { memberId: acct.memberId });
      setReceipt(r);
      m.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setFaucetBusy(false);
    }
  };

  if (m.error && !view) {
    return (
      <div className="wrap" style={{ paddingTop: 48 }}>
        <div className="error-box">Couldn't load member #{acct.memberId}: {m.error}</div>
      </div>
    );
  }

  return (
    <div className="wrap console">
      <PageHead>
        <div className="welcome rise">
          <div>
            <div className="eyebrow" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              Member <span className="mono">#{acct.memberId}</span>
              <span className={`badge ${acct.kind === "passkey" ? "badge-passkey" : "badge-demo"}`}>{acct.kind === "passkey" ? "Passkey" : "Demo key"}</span>
              {view?.seeded && <span className="badge badge-seeded">Seeded</span>}
            </div>
            <h1 className="h1" style={{ marginTop: 6 }}>Welcome back</h1>
          </div>
          {view && (
            <div className="quota" title="Sponsored actions today (resets at 00:00 UTC)">
              {view.quota.used}/{view.quota.perDay} free actions today
              <div className="bar"><i style={{ width: `${Math.min(100, (100 * view.quota.used) / Math.max(1, view.quota.perDay))}%` }} /></div>
            </div>
          )}
        </div>

        <div className="actions rise d1">
          <button className="btn btn-ink" onClick={() => setDialog(open.send())}>↗ Send</button>
          <button className="btn btn-pill" onClick={() => setDialog(open.envelope())}>＋ Envelope</button>
          <Link className="btn btn-pill" to="/payroll">≋ Pay a salary</Link>
          <button className="btn btn-pill" onClick={() => setDialog(open.withdraw())}>↧ Withdraw</button>
          <button className="btn btn-pill" onClick={() => setDialog(open.guardian())}>⌂ Guardian</button>
        </div>
      </PageHead>

      {receipt && (
        <div className="ok-box flash-in" role="status" style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <span>Done. Confirmed in ledger {receipt.ledger.toLocaleString("en-US")}.</span>
          <TxLink cfg={cfg} tx={receipt.hash}>view transaction</TxLink>
        </div>
      )}
      {err && <div className="error-box">{err}</div>}

      <div className="grid-2">
        <div className="balance-card rise d2">
          <span className="eyebrow">Available balance</span>
          {view ? <Money stroops={available} size={56} /> : <span className="skeleton" style={{ height: 56, width: 260 }} />}
          <div className="bal-split">
            <span>In envelopes<b className="num">{xlm(envTotal)} XLM</b></span>
            <span>Total<b className="num">{xlm(available + envTotal)} XLM</b></span>
            {usdc > 0n && <span>USDC<b className="num">{xlm(usdc)}</b></span>}
            {view && <span>Guardian<b>{view.member.guardian ? `#${view.member.guardian}` : "none"}</b></span>}
          </div>
        </div>

        <div className="card card-pad rise d3" style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <div className="row-head" style={{ marginBottom: 0 }}>
            <h2 className="h2">Add money</h2>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            Pay XLM to your W-address from any Stellar wallet. The colony credits it to you automatically.
          </p>
          <div className="mono" style={{ wordBreak: "break-all", fontSize: 13, background: "var(--mist)", padding: 12, borderRadius: 12 }}>
            {view?.wAddress ?? "…"}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {view && <Copy text={view.wAddress} label="Copy W-address" />}
            {view && !view.faucetUsed && (
              <button className="btn btn-moss" onClick={faucet} disabled={faucetBusy} style={{ minHeight: 40 }}>
                {faucetBusy ? "Depositing…" : `Welcome deposit${cfg ? ` · ${xlm(cfg.faucetStroops, 0)} XLM` : ""}`}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card card-pad rise d3">
          <div className="row-head">
            <h2 className="h2">Activity</h2>
            <span className="muted" style={{ fontSize: 13 }}>from the indexer</span>
          </div>
          <Activity view={view} cfg={cfg} me={acct.memberId} />
        </div>
        <div className="card card-pad rise d4">
          <div className="row-head">
            <h2 className="h2">Envelopes</h2>
            <button className="btn btn-pill" onClick={() => setDialog(open.envelope())}>＋ New</button>
          </div>
          {!view ? (
            <div className="skeleton" style={{ height: 120 }} />
          ) : view.envelopes.length === 0 ? (
            <div className="empty">
              <LeafEnvelope size={72} className="art-bob" />
              <b style={{ color: "var(--ink)" }}>No envelopes yet</b>
              Set money aside for rent or groceries, with a monthly cap on spending.
            </div>
          ) : (
            <div className="env-list">
              {view.envelopes.map((e) => {
                const spent = e.window === monthIndex() ? BigInt(e.spent) : 0n;
                const cap = BigInt(e.monthly_cap);
                const pct = cap > 0n ? Number((spent * 1000n) / cap) / 10 : 0;
                return (
                  <div className="env" key={e.id}>
                    <div>
                      <b>{e.name}</b>
                      <div className="hint num">
                        {xlm(spent)} of {xlm(cap)} spent this month
                      </div>
                    </div>
                    <div className="num" style={{ textAlign: "right", fontWeight: 600 }}>
                      {xlm(e.balance)} <span className="hint">XLM</span>
                    </div>
                    <div className={`bar ${pct >= 100 ? "over" : ""}`}><i style={{ width: `${Math.min(100, pct)}%` }} /></div>
                    <div style={{ gridColumn: "1 / -1", display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button className="btn btn-pill" onClick={() => setDialog(open.spend(e))}>Pay</button>
                      <button className="btn btn-pill" onClick={() => setDialog(open.fund(e))}>Fill</button>
                      <button className="btn btn-pill" onClick={() => setDialog(open.drain(e))}>Empty</button>
                      <button className="btn btn-pill" onClick={() => setDialog(open.cap(e))}>Cap</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <p className="hint" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {view && <span>Joined {ago(Number(view.member.joined_at))} · sponsor {short(view.member.sponsor)}</span>}
        <button
          className="btn btn-pill"
          style={{ minHeight: 32, fontSize: 13 }}
          onClick={() => {
            if (confirm(acct.kind === "demo" ? "Forget this demo key? Without it nobody can use this account again." : "Sign out of this browser? Your passkey can sign you back in.")) forgetAccount();
          }}
        >
          {acct.kind === "demo" ? "Forget demo key" : "Sign out"}
        </button>
      </p>

      {view && view.wards.length > 0 && (
        <div className="card card-pad rise">
          <div className="row-head">
            <h2 className="h2">Family accounts you look after</h2>
            <span className="hint">they named you guardian</span>
          </div>
          <div className="env-list">
            {view.wards.map((w) => (
              <Ward key={w} id={w} cfg={cfg} onSend={() => {
                setActingFor(w);
                setDialog({ ...open.send(), title: `Send from #${w}`, fields: open.send().fields.map((f) => (f.key === "amount" ? { ...f, hint: undefined } : f)) });
              }} />
            ))}
          </div>
        </div>
      )}

      {dialog && (
        <ActionDialog
          acct={acct}
          dialog={dialog}
          account={actingFor}
          onClose={() => {
            setDialog(null);
            setActingFor(undefined);
          }}
          onDone={(r) => {
            setActingFor(undefined);
            done(r);
          }}
        />
      )}
    </div>
  );
}

function Ward({ id, cfg, onSend }: { id: string; cfg: Config | null; onSend: () => void }) {
  const w = usePoll<MemberView>(`/api/members/${id}`, 15000);
  const bal = w.data && cfg ? w.data.balances[cfg.assets.xlm] ?? "0" : null;
  return (
    <div className="env">
      <div>
        <b className="mono">#{id}</b>
        <div className="hint">{w.data ? `${w.data.envelopes.length} envelopes · ${w.data.streamsOut.length} streams out` : "loading…"}</div>
      </div>
      <div className="num" style={{ textAlign: "right", fontWeight: 600 }}>
        {bal === null ? "—" : xlm(bal)} <span className="hint">XLM</span>
      </div>
      <div style={{ gridColumn: "1 / -1" }}>
        <button className="btn btn-pill" onClick={onSend}>Send from #{id}</button>
      </div>
    </div>
  );
}

function capLeft(e: Envelope) {
  const spent = e.window === monthIndex() ? BigInt(e.spent) : 0n;
  const left = BigInt(e.monthly_cap) - spent;
  return left > 0n ? left : 0n;
}

function Activity({ view, cfg, me }: { view: MemberView | null; cfg: Config | null; me: string }) {
  const rows = useMemo(() => view?.activity ?? [], [view]);
  if (!view) return <div className="skeleton" style={{ height: 200 }} />;
  if (rows.length === 0)
    return (
      <div className="empty">
        <Acorn size={72} className="art-bob" />
        <b style={{ color: "var(--ink)" }}>Nothing yet</b>
        Take the welcome deposit or share your W-address to get started.
      </div>
    );
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            <th>What</th>
            <th className="r">Amount</th>
            <th className="r hide-md">Tx</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 14).map((e) => {
            const d = describe(e, cfg, me);
            return (
              <tr key={e.id}>
                <td className="muted" style={{ whiteSpace: "nowrap", fontSize: 14 }}>{ago(e.ts)}</td>
                <td>{d.text}</td>
                <td className={`r num ${d.sign === 1 ? "amount-in" : "amount-out"}`} style={{ whiteSpace: "nowrap" }}>
                  {d.amount ? `${d.sign === 1 ? "+" : d.sign === -1 ? "−" : ""}${d.amount}` : ""}
                </td>
                <td className="r hide-md"><TxLink cfg={cfg} tx={e.tx} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
