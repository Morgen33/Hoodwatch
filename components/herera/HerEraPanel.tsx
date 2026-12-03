"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { HER_ERA, HOLDER_HOST_PRICE, MINT_ACCESS, herEraArt, linkMessage } from "@/lib/herera/config";
import { PlanButton } from "@/components/billing/PlanButton";
import { LocalTime } from "@/components/LocalTime";

type Wallet = { address: string; held: number; last_checked_at: string };
type Status = { enabled: boolean; wallets: Wallet[]; unclaimed: number; holder: boolean; warning?: string };
type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

const noop = () => () => {};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const hex = (s: string) => "0x" + Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, "0")).join("");

export function HerEraPanel({
  userId,
  mintAccess,
  hasLiveSub,
}: {
  userId: string;
  mintAccess: { plan: "host" | "pro"; until: string } | null;
  hasLiveSub: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [manual, setManual] = useState(false);
  const [addr, setAddr] = useState("");
  const [sig, setSig] = useState("");
  const [issuedAt, setIssuedAt] = useState(() => new Date().toISOString());
  // Whether the browser has an injected wallet (MetaMask, Rabby, Coinbase...). False on the server.
  const hasWallet = useSyncExternalStore(
    noop,
    () => !!(window as unknown as { ethereum?: Eth }).ethereum,
    () => false,
  );

  const load = useCallback(async () => {
    const r = await fetch("/api/herera/status", { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    if (r && !r.error) setStatus(r);
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/herera/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((r) => { if (live && r && !r.error) setStatus(r); })
      .catch(() => null);
    return () => { live = false; };
  }, []);

  async function link(address: string, signature: string, at: string) {
    const r = await fetch("/api/herera/link", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address, signature, issuedAt: at }),
    }).then((r) => r.json()).catch(() => ({ error: "Network hiccup. Try again." }));
    if (r.error) setMsg({ ok: false, text: r.error });
    else {
      setMsg({ ok: true, text: r.warning ?? (r.held ? `Linked. That wallet holds ${r.held} HER ERA.` : "Linked. No HER ERA in that wallet yet.") });
      setManual(false);
      setSig("");
      await load();
      router.refresh();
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

  async function claim(plan: "host" | "pro") {
    setBusy(plan);
    setMsg(null);
    const r = await fetch("/api/herera/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan }) })
      .then((r) => r.json())
      .catch(() => ({ error: "Network hiccup. Try again." }));
    setBusy(null);
    if (r.error) setMsg({ ok: false, text: r.error });
    else {
      setMsg({ ok: true, text: `Done. ${plan === "pro" ? "Pro" : "Host"} is free until ${new Date(r.until).toLocaleDateString()} (token${r.tokens.length > 1 ? "s" : ""} #${r.tokens.join(", #")}).` });
      await load();
      router.refresh();
    }
  }

  async function unlink(address: string) {
    setBusy("unlink");
    await fetch(`/api/herera/link?address=${address}`, { method: "DELETE" }).catch(() => null);
    setBusy(null);
    await load();
    router.refresh();
  }

  const wallets = status?.wallets ?? [];
  const held = wallets.reduce((n, w) => n + (w.held ?? 0), 0);
  const unclaimed = status?.unclaimed ?? 0;
  const manualMessage = addr && /^0x[0-9a-fA-F]{40}$/.test(addr.trim()) ? linkMessage(userId, addr.trim(), issuedAt) : null;

  return (
    <section id="mint" className="card overflow-hidden scroll-mt-6" style={{ padding: 0 }}>
      <div className="hero-wash grain p-6 sm:p-8 grid gap-6 md:grid-cols-[1fr_auto] items-center">
        <div>
          <div className="eyebrow">HER ERA</div>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl tracking-tight">
            Mint to <em className="italic" style={{ color: "var(--accent)" }}>unlock.</em>
          </h2>
          <p className="mt-2 text-sm max-w-xl" style={{ color: "color-mix(in srgb, var(--text) 80%, transparent)" }}>
            {MINT_ACCESS.host.mints} new mint = {MINT_ACCESS.host.days} days of Host. {MINT_ACCESS.pro.mints} new mints = {MINT_ACCESS.pro.days} days of Pro.
            Holding any HER ERA = Host at ${HOLDER_HOST_PRICE}/month for as long as you hold.
          </p>
        </div>
        <div className="flex -space-x-6">
          {[2, 3, 7].map((n) => (
            <img key={n} src={herEraArt(n)} alt="" width={72} height={108} className="w-[72px] h-[108px] rounded-lg object-cover" style={{ border: "2px solid #2a080d" }} />
          ))}
        </div>
      </div>

      <div className="p-6 sm:p-8 space-y-6">
        {mintAccess && (
          <div className="rounded-xl p-4 text-sm" style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)" }}>
            <b>{mintAccess.plan === "pro" ? "Pro" : "Host"} is on HER ERA until <LocalTime t={mintAccess.until} />.</b>{" "}
            <span className="muted">After that you drop to your paid plan, or Free. Holders can keep Host at ${HOLDER_HOST_PRICE}/month.</span>
          </div>
        )}

        {status && !status.enabled && (
          <div className="text-sm muted">HER ERA verification switches on together with payments. You can mint now and link your wallet then; every mint still counts.</div>
        )}

        <div>
          <div className="label">Your wallets</div>
          {wallets.length ? (
            <ul className="mt-2 space-y-2">
              {wallets.map((w) => (
                <li key={w.address} className="flex items-center gap-3 text-sm rounded-xl px-3 py-2" style={{ background: "var(--panel-2)" }}>
                  <a className="font-mono" href={`https://etherscan.io/address/${w.address}`} target="_blank" rel="noreferrer">{short(w.address)}</a>
                  <span className="muted">holds {w.held} HER ERA</span>
                  <button className="ml-auto text-xs muted hover:text-white" disabled={!!busy} onClick={() => unlink(w.address)}>Remove</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm muted">No wallet linked yet. Linking is a free signature: no transaction, no gas.</p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {hasWallet && (
              <button className="btn btn-primary" disabled={!!busy} onClick={connectAndSign}>
                {busy === "link" ? "Check your wallet…" : wallets.length ? "Link another wallet" : "Connect wallet and sign"}
              </button>
            )}
            <button className={`btn ${hasWallet ? "btn-ghost" : "btn-primary"}`} onClick={() => { setManual((m) => !m); setIssuedAt(new Date().toISOString()); }}>
              {hasWallet ? "Or paste an address" : "Link a wallet"}
            </button>
            <a className="btn btn-ghost" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">Mint HER ERA ↗</a>
          </div>

          {manual && (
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

        {wallets.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl p-4" style={{ border: "1px solid var(--line)" }}>
              <div className="label">New mints, unused</div>
              <div className="mt-1 font-display text-3xl">{status ? unclaimed : "…"}</div>
              <p className="text-xs muted mt-1">Paid mints from your linked wallets that are still there and haven&apos;t unlocked anything yet.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn btn-primary" disabled={!!busy || unclaimed < MINT_ACCESS.host.mints} onClick={() => claim("host")}>
                  {busy === "host" ? "Unlocking…" : `${MINT_ACCESS.host.days} days of Host · uses ${MINT_ACCESS.host.mints}`}
                </button>
                <button className="btn" disabled={!!busy || unclaimed < MINT_ACCESS.pro.mints} onClick={() => claim("pro")}>
                  {busy === "pro" ? "Unlocking…" : `${MINT_ACCESS.pro.days} days of Pro · uses ${MINT_ACCESS.pro.mints}`}
                </button>
              </div>
            </div>
            <div className="rounded-xl p-4" style={{ border: "1px solid var(--line)" }}>
              <div className="label">Holder price</div>
              <div className="mt-1 font-display text-3xl">{held > 0 ? `$${HOLDER_HOST_PRICE}/mo` : "—"}</div>
              <p className="text-xs muted mt-1">
                {held > 0
                  ? `You hold ${held} HER ERA, so Host is $${HOLDER_HOST_PRICE}/month for as long as you keep at least one. We check daily.`
                  : "Hold any HER ERA in a linked wallet, minted or bought, and Host is $5/month."}
              </p>
              {held > 0 && !hasLiveSub && (
                <div className="mt-3">
                  <PlanButton plan="holder" primary>Get Host at ${HOLDER_HOST_PRICE}/month</PlanButton>
                </div>
              )}
              {held > 0 && hasLiveSub && (
                <form action="/api/herera/holder-price" method="post" className="mt-3">
                  <button className="btn">Switch my Host plan to ${HOLDER_HOST_PRICE}/month</button>
                </form>
              )}
            </div>
          </div>
        )}

        {msg && <div className="text-sm" style={{ color: msg.ok ? "var(--accent)" : "var(--hot)" }}>{msg.text}</div>}
        {status?.warning && <div className="text-xs muted">{status.warning}</div>}
      </div>
    </section>
  );
}
