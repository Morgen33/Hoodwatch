"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { CHAINS, CHAIN_IDS, acceptedChains, chainLabel, detectChains, isChainId, isValidFor, whyInvalid, type CampaignChain, type ChainId } from "@/lib/chains";

export function ClaimForm({
  slug, handle, reactions, chain, existing, existingChain,
}: { slug: string; handle: string; reactions: number; chain: CampaignChain; existing: string | null; existingChain: string | null }) {
  const accepted = acceptedChains(chain);
  const [wallet, setWallet] = useState(existing ?? "");
  // "auto" reads the chain from the address. Anyone can still pick one by hand.
  const [pick, setPick] = useState<"auto" | ChainId>("auto");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(existing);
  const [err, setErr] = useState<string | null>(null);

  const found = detectChains(wallet).filter((c) => accepted.includes(c));
  const chosen: ChainId | null = chain !== "any" ? chain : pick !== "auto" ? pick : found.length === 1 ? found[0] : null;
  const unsure = chain === "any" && pick === "auto" && found.length > 1;
  const existingName = isChainId(existingChain) ? chainLabel(existingChain) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const w = wallet.trim();
    if (!chosen) return setErr(unsure ? `That address fits more than one chain. Pick ${found.map((c) => CHAINS[c].label).join(" or ")} above.` : whyInvalid(w, accepted));
    if (!isValidFor(chosen, w)) return setErr(whyInvalid(w, [chosen]));
    setBusy(true);
    setErr(null);
    const { error } = await createClient().rpc("submit_claim", { p_slug: slug, p_wallet: w, p_chain: chosen });
    setBusy(false);
    if (error) return setErr(error.message);
    setSaved(w);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="rounded-xl p-3 text-sm" style={{ background: "var(--panel-2)" }}>
        ✅ <b>@{handle}</b> — {reactions} reactions logged. You&apos;re eligible.
      </div>

      {chain === "any" ? (
        <label className="space-y-1 block">
          <span className="label">Chain</span>
          <select className="input" value={pick} onChange={(e) => { setPick(e.target.value as "auto" | ChainId); setErr(null); }}>
            <option value="auto">Detect from my address</option>
            {CHAIN_IDS.map((c) => <option key={c} value={c}>{CHAINS[c].label}</option>)}
          </select>
        </label>
      ) : (
        <p className="text-sm muted">This list takes wallets from: {CHAINS[chain as ChainId]?.hint ?? chainLabel(chain)}.</p>
      )}

      <label className="space-y-1 block">
        <span className="label">Your wallet address</span>
        <input className="input font-mono text-sm" value={wallet} onChange={(e) => { setWallet(e.target.value); setSaved(null); setErr(null); }}
          placeholder={chosen ? CHAINS[chosen].placeholder : "Paste your address"} spellCheck={false} autoComplete="off" />
      </label>
      {chain === "any" && wallet.trim() && pick === "auto" && (
        <p className="text-xs muted">
          {found.length === 1 ? <>Looks like <b>{CHAINS[found[0]].label}</b>.</>
            : unsure ? <>That could be {found.map((c) => CHAINS[c].label).join(" or ")}. Pick one above.</>
            : <>We don&apos;t recognize that address yet.</>}
        </p>
      )}
      {(chosen === "ethereum" || chosen === "robinhood") && <p className="text-xs muted">One 0x address works on every EVM chain, including Robinhood Chain: {CHAINS.ethereum.hint}.</p>}
      <p className="text-xs muted">Public address only. Never share a seed phrase or private key — nobody legit will ever ask for it.</p>

      <button className="btn btn-primary w-full justify-center" disabled={busy || !wallet.trim()}>
        {busy ? "Saving…" : existing ? "Update wallet" : "Submit wallet"}
      </button>
      {saved && !err && (
        <p className="text-sm" style={{ color: "var(--accent)" }}>
          You&apos;re on the list with {saved.slice(0, 6)}…{saved.slice(-4)}{saved === existing && existingName ? ` (${existingName})` : ""} 🎉
        </p>
      )}
      {err && <p className="text-sm" style={{ color: "var(--hot)" }}>{err}</p>}
    </form>
  );
}
