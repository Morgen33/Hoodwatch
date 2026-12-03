"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { HER_ERA, HOLD_ACCESS, herEraArt, linkMessage } from "@/lib/herera/config";

type Wallet = { address: string; held: number; last_checked_at: string };
type Status = { enabled: boolean; wallets: Wallet[]; held: number; plan: "host" | "pro" | null; warning?: string };
type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

const noop = () => () => {};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const hex = (s: string) => "0x" + Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, "0")).join("");

export function HerEraPanel({
  userId,
  holderAccess,
}: {
  userId: string;
  holderAccess: { plan: "host" | "pro"; held: number } | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [manual, setManual] = useState(false);
  const [addr, setAddr] = useState("");
  const [sig, setSig] = useState("");
  const [issuedAt, setIssuedAt] = useState(() => new Date().toISOString());
  const hasWallet = useSyncExternalStore(
    noop,
    () => !!(window as unknown as { ethereum?: Eth }).ethereum,
    () => false,
  );

  useEffect(() => {
    let live = true;
    fetch("/api/herera/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((r) => { if (live && r && !r.error) setStatus(r); })
      .catch(() => null);
    return () => { live = false; };
  }, []);

  async function reload() {
    const r = await fetch("/api/herera/status", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (r && !r.error) setStatus(r);
    router.refresh();
  }

  async function link(address: string, signature: string, at: string) {
    const r = await fetch("/api/herera/link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address, signature, issuedAt: at }),
    }).then((r) => r.json()).catch(() => ({ error: "Network hiccup. Try again." }));
    if (r.error) setMsg({ ok: false, text: r.error });
    else {
      const plan = r.plan === "pro" ? "Pro is free" : r.plan === "host" ? "Host is free" : "No HER ERA in that wallet yet";
      setMsg({ ok: true, text: r.warning ?? (r.plan ? `Linked. ${plan} with ${r.held} HER ERA.` : "Linked. No HER ERA in that wallet yet.") });
      setManual(false);
      setSig("");
      await reload();
    }
  }

  async function connectAndSign() {
    const eth = (window as unknown as { ethereum?: Eth }).ethereum;
    if (!eth) return setManual(true);
    setBusy("link");
    setMsg(null);
    try {
      const [account] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const at = new Date().toISOString();
      const signature = (await eth.request({ method: "personal_sign", params: [hex(linkMessage(userId, account, at)), account] })) as string;
      await link(account, signature, at);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error && /reject|denied/i.test(e.message) ? "You cancelled the signature. Nothing was linked." : "Your wallet didn't sign. Try again, or paste a signature instead." });
    } finally {
      setBusy(null);
    }
  }

  async function unlink(address: string) {
    setBusy("unlink");
    await fetch(`/api/herera/link?address=${address}`, { method: "DELETE" }).catch(() => null);
    setBusy(null);
    await reload();
  }

  const wallets = status?.wallets ?? [];
  const held = status?.held ?? holderAccess?.held ?? 0;
  const plan = status?.plan ?? holderAccess?.plan ?? null;
  const manualMessage = addr && /^0x[0-9a-fA-F]{40}$/.test(addr.trim()) ? linkMessage(userId, addr.trim(), issuedAt) : null;

  return (
    <section id="mint" className="card overflow-hidden scroll-mt-6" style={{ padding: 0 }}>
      <div className="hero-wash grain p-6 sm:p-8 grid gap-6 md:grid-cols-[1fr_auto] items-center">
        <div>
          <div className="eyebrow">HER ERA</div>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl tracking-tight">
            Hold to <em className="italic" style={{ color: "var(--accent)" }}>unlock.</em>
          </h2>
          <p className="mt-2 text-sm max-w-xl" style={{ color: "color-mix(in srgb, var(--text) 80%, transparent)" }}>
            Hold {HOLD_ACCESS.host} HER ERA and Host is free. Hold {HOLD_ACCESS.pro} and Pro is free, for as long as they stay in your wallet.
          </p>
        </div>
        <div className="flex -space-x-6">
          {[2, 3, 7].map((n) => (
            <img key={n} src={herEraArt(n)} alt="" width={72} height={108} className="w-[72px] h-[108px] rounded-lg object-cover" style={{ border: "2px solid #2a080d" }} />
          ))}
        </div>
      </div>

      <div className="p-6 sm:p-8 space-y-6">
        {plan && (
          <div className="rounded-xl p-4 text-sm" style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)" }}>
            <b>{plan === "pro" ? "Pro" : "Host"} is free with your {held} HER ERA.</b>{" "}
            <span className="muted">
              {plan === "host" ? `Hold ${HOLD_ACCESS.pro} for Pro.` : "You're on Pro."} If you sell or move them, this drops with them. We check daily.
            </span>
          </div>
        )}

        {status && !status.enabled && (
          <div className="text-sm muted">HER ERA verification switches on together with payments. You can mint or buy now and link your wallet then; every piece you hold will still count.</div>
        )}

        <div>
          <div className="label">Your wallet</div>
          {wallets.length ? (
            <ul className="mt-2 space-y-2">
              {wallets.map((w) => (
                <li key={w.address} className="flex items-center gap-3 text-sm rounded-xl px-3 py-2" style={{ background: "var(--panel-2)" }}>
                  <a className="font-mono" href={`https://etherscan.io/address/${w.address}`} target="_blank" rel="noreferrer">{short(w.address)}</a>
                  <span className="muted">{held} unlocking Tapped In</span>
                  <button className="ml-auto text-xs muted hover:text-white" disabled={!!busy} onClick={() => unlink(w.address)}>Remove</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm muted">No wallet linked yet. Linking is a free signature: no transaction, no gas. One wallet per account.</p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {!wallets.length && hasWallet && (
              <button className="btn btn-primary" disabled={!!busy} onClick={connectAndSign}>
                {busy === "link" ? "Check your wallet…" : "Connect wallet and sign"}
              </button>
            )}
            {!wallets.length && (
              <button className={`btn ${hasWallet ? "btn-ghost" : "btn-primary"}`} onClick={() => { setManual((m) => !m); setIssuedAt(new Date().toISOString()); }}>
                {hasWallet ? "Or paste an address" : "Link a wallet"}
              </button>
            )}
            <a className="btn btn-ghost" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">Mint HER ERA ↗</a>
          </div>

          {manual && !wallets.length && (
            <div className="mt-4 space-y-3 rounded-xl p-4" style={{ border: "1px dashed var(--line)" }}>
              <label className="block text-sm">
                <span className="label">Wallet address</span>
                <input className="input mt-1 font-mono" placeholder="0x…" value={addr} onChange={(e) => setAddr(e.target.value)} />
              </label>
              {manualMessage && (
                <>
                  <div className="text-sm">
                    Sign this exact message with that wallet (in MetaMask, Rabby, Etherscan&apos;s &ldquo;Verified Signatures&rdquo;, or any wallet that can sign a message), then paste the signature. It&apos;s good for 15 minutes.
                  </div>
                  <textarea readOnly className="input font-mono text-xs h-36" value={manualMessage} onFocus={(e) => e.currentTarget.select()} />
                  <label className="block text-sm">
                    <span className="label">Signature</span>
                    <input className="input mt-1 font-mono" placeholder="0x…" value={sig} onChange={(e) => setSig(e.target.value)} />
                  </label>
                  <button className="btn btn-primary" disabled={!sig || !!busy} onClick={async () => { setBusy("link"); await link(addr.trim(), sig.trim(), issuedAt); setBusy(null); }}>
                    Verify and link
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {msg && <div className="text-sm" style={{ color: msg.ok ? "var(--accent)" : "var(--hot)" }}>{msg.text}</div>}
        {status?.warning && <div className="text-xs muted">{status.warning}</div>}
      </div>
    </section>
  );
}
