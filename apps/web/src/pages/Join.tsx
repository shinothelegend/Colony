import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { short, TxLink, useAccount, xlm } from "../components/ui.tsx";
import { api, useConfig } from "../lib/api.ts";
import {
  createPasskey,
  newDemoKey,
  passkeysSupported,
  recoverPasskeyAccount,
  saveAccount,
  type Account,
} from "../lib/wallet.ts";

type JoinResp = { memberId: string; wAddress: string; hash: string; explorer: string; feePaidByMember: string };

export function Join() {
  const cfg = useConfig();
  const existing = useAccount();
  const nav = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [joined, setJoined] = useState<(JoinResp & { kind: Account["kind"] }) | null>(null);
  const [funded, setFunded] = useState<{ hash: string } | null>(null);
  const step = funded ? 3 : joined ? 2 : 1;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      const m = (e as Error).message;
      setErr(/NotAllowedError|timed out|not allowed/i.test(m) ? "The passkey prompt was closed. Try again when you're ready." : m);
    } finally {
      setBusy(null);
    }
  };

  const withPasskey = () =>
    run("passkey", async () => {
      const pk = await createPasskey();
      const r = await api<JoinResp>("/api/join", { signer: { type: "passkey", publicKey: pk.publicKey } });
      saveAccount({ kind: "passkey", memberId: r.memberId, publicKey: pk.publicKey, credentialId: pk.credentialId, createdAt: Date.now() });
      setJoined({ ...r, kind: "passkey" });
    });

  const withDemo = () =>
    run("demo", async () => {
      const k = newDemoKey();
      const r = await api<JoinResp>("/api/join", { signer: { type: "ed25519", publicKey: k.publicKey } });
      saveAccount({ kind: "demo", memberId: r.memberId, publicKey: k.publicKey, secret: k.secret, createdAt: Date.now() });
      setJoined({ ...r, kind: "demo" });
    });

  const signIn = () =>
    run("signin", async () => {
      await recoverPasskeyAccount();
      nav("/app");
    });

  const fund = () =>
    run("fund", async () => {
      if (!joined) return;
      const r = await api<{ hash: string }>("/api/faucet", { memberId: joined.memberId });
      setFunded(r);
    });

  return (
    <div className="wrap join">
      <div>
        <div className="eyebrow rise">Open an account</div>
        <h1 className="h-display rise d1" style={{ fontSize: "clamp(40px, 5.6vw, 76px)" }}>
          {joined ? (
            <>
              Welcome,
              <br />
              member <span style={{ color: "var(--moss)" }}>#{joined.memberId}</span>.
            </>
          ) : (
            <>
              A bank account
              <br />
              in one tap.
            </>
          )}
        </h1>
        <ol className="join-steps rise d2">
          <li className={step === 1 ? "on" : "done"}>
            <div>
              <b>Make a passkey</b>
              <div className="hint">Face, fingerprint or device PIN. The private key never leaves your device.</div>
            </div>
          </li>
          <li className={step === 2 ? "on" : step > 2 ? "done" : ""}>
            <div>
              <b>Get your W-address</b>
              <div className="hint">The colony registers your key and gives you a member number. You pay no fee.</div>
            </div>
          </li>
          <li className={funded ? "done" : step === 3 ? "on" : ""}>
            <div>
              <b>Take the welcome deposit</b>
              <div className="hint">
                {cfg ? `${xlm(cfg.faucetStroops, 0)} testnet XLM, once per member.` : "Testnet XLM, once per member."} Testnet money has no
                value.
              </div>
            </div>
          </li>
        </ol>
      </div>

      <div className="card join-card rise d2">
        {existing && !joined && (
          <div className="ok-box">
            This browser already holds member <b className="mono">#{existing.memberId}</b>.{" "}
            <Link to="/app">Go to your console →</Link>
          </div>
        )}

        {!joined && (
          <>
            <h2 className="h2">Create your account</h2>
            {passkeysSupported() ? (
              <button className="btn btn-moss btn-lg btn-block" onClick={withPasskey} disabled={!!busy}>
                {busy === "passkey" ? "Waiting for your passkey…" : "Create a passkey and join"}
              </button>
            ) : (
              <div className="error-box">This browser can't make passkeys. Use the demo option below, or another browser.</div>
            )}
            <button className="btn btn-ghost btn-block" onClick={signIn} disabled={!!busy || !passkeysSupported()}>
              {busy === "signin" ? "Looking for your membership…" : "I already have a Colony passkey"}
            </button>
            <div className="or">or, for a quick look</div>
            <button className="btn btn-pill btn-block" onClick={withDemo} disabled={!!busy} style={{ minHeight: 48 }}>
              {busy === "demo" ? "Joining…" : "Join with a demo key"} <span className="badge badge-demo">Demo</span>
            </button>
            <p className="hint" style={{ margin: 0 }}>
              A demo key is an Ed25519 key kept in this browser's storage. It's a real member on testnet, but anyone with access to this
              browser can use it, and clearing site data loses it.
            </p>
          </>
        )}

        {joined && (
          <>
            <div className="cell-born" aria-hidden>
              <svg width="96" height="96" viewBox="0 0 32 32">
                <path d="M16 3l11.26 6.5v13L16 29 4.74 22.5v-13z" fill="#1E5B3E" />
                <path d="M16 10l5.2 3v6L16 22l-5.2-3v-6z" fill="#E8A13C" />
              </svg>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span className="badge badge-organic">Organic member</span>
              <span className={`badge ${joined.kind === "passkey" ? "badge-passkey" : "badge-demo"}`}>{joined.kind === "passkey" ? "Passkey" : "Demo key"}</span>
              <span className="hint">fee you paid: 0 XLM</span>
            </div>
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Your W-address</div>
              <div className="mono" style={{ wordBreak: "break-all", fontSize: 15 }}>{joined.wAddress}</div>
            </div>
            <div className="hint">
              Registered in <TxLink cfg={cfg} tx={joined.hash}>{short(joined.hash, 8, 0)}</TxLink>
            </div>
            {!funded ? (
              <button className="btn btn-moss btn-lg btn-block" onClick={fund} disabled={!!busy}>
                {busy === "fund" ? "Depositing…" : `Take the welcome deposit${cfg ? ` (${xlm(cfg.faucetStroops, 0)} XLM)` : ""}`}
              </button>
            ) : (
              <div className="ok-box">
                Deposited. <TxLink cfg={cfg} tx={funded.hash} />
              </div>
            )}
            <Link to="/app" className={`btn btn-block ${funded ? "btn-ink btn-lg" : "btn-ghost"}`}>
              Open my console
            </Link>
          </>
        )}

        {err && <div className="error-box" role="alert">{err}</div>}
      </div>
    </div>
  );
}
