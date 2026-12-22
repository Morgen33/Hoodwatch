import Link from "next/link";
import { EXTENSION_VERSION } from "@/lib/extension";
import { ExtensionVersion } from "@/components/billing/ExtensionVersion";
import { getUser } from "@/lib/supabase/server";
import { getEntitlement } from "@/lib/billing/entitlements";
import { LocalTime } from "@/components/LocalTime";
import { KeyGenerator } from "./KeyGenerator";

export const metadata = { title: "Extension — Tapped In" };

/** The extension checks in every few minutes while Chrome is open, so half an hour of silence means it isn't connected right now. */
function checkedInLately(seenAt: string | null) {
  return !!seenAt && Date.now() - new Date(seenAt).getTime() < 30 * 60_000;
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="card flex gap-4">
      <span className="font-display italic text-3xl leading-none w-8 shrink-0" style={{ color: "var(--accent)" }}>{n}</span>
      <div className="flex-1 space-y-2 text-sm">
        <h2 className="font-bold text-base">{title}</h2>
        {children}
      </div>
    </li>
  );
}

export default async function ExtensionPage() {
  const { supabase, user } = await getUser();
  const [{ data: profile }, ent] = await Promise.all([
    supabase.from("profiles").select("ingest_token_hash, extension_seen_at").eq("id", user!.id).single(),
    getEntitlement(),
  ]);
  const hasKey = !!profile?.ingest_token_hash;
  const seenAt = (profile?.extension_seen_at as string | null) ?? null;
  const recent = checkedInLately(seenAt);
  const unlocked = ent.billedPlan !== "free";

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <div className="eyebrow">Chrome extension</div>
        <h1 className="mt-2 font-display text-4xl tracking-tight">Set up the extension</h1>
        <p className="muted mt-2">
          The extension catches reactions while you&apos;re in a Space on x.com and syncs them here. It needs Chrome (or Brave or Edge) on a computer.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card">
          <div className="label">Status</div>
          <div className="mt-1 font-bold" style={{ color: recent ? "var(--accent)" : undefined }}>
            {seenAt ? (recent ? "Connected" : "Not connected right now") : hasKey ? "Key made, not heard from the extension yet" : "Not set up yet"}
          </div>
          <div className="text-xs muted mt-1">
            {seenAt ? <>Last checked in <LocalTime t={seenAt} /></> : "This updates a few minutes after you paste your key."}
          </div>
        </div>
        <div className="card">
          <div className="label">Your plan</div>
          <div className="mt-1 font-bold">{unlocked ? "Tapped In: everything unlocked" : "Free"}</div>
          <div className="text-xs muted mt-1">
            {unlocked ? (
              "The extension shows who reacted, the leaderboard, giveaways and Post to Jumbotron."
            ) : (
              <>The extension shows live emoji totals. The leaderboard, who reacted, giveaways and Post to Jumbotron need the full plan. <Link className="link" href="/dashboard/billing">Unlock</Link>. Got a code? Enter it on your <Link className="link" href="/dashboard/billing#promo">Plan &amp; billing</Link> page.</>
            )}
          </div>
        </div>
      </div>

      <ExtensionVersion latest={EXTENSION_VERSION} />

      <ol className="space-y-3">
        <Step n={1} title="Download the extension">
          <a className="btn btn-primary" href="/tappedin-extension.zip" download>Download Tapped In (v{EXTENSION_VERSION})</a>
          <p className="muted">Double-click the zip to unzip it, then move the <code>extension</code> folder somewhere it can stay, like Documents. Chrome loads it from there, so don&apos;t delete it.</p>
        </Step>
        <Step n={2} title="Load it in Chrome (Developer mode)">
          <p>
            Tapped In isn&apos;t on the Chrome Web Store yet, so you add it yourself. It takes a minute:
          </p>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Type <code>chrome://extensions</code> in the address bar and press Enter.</li>
            <li>Turn on <b>Developer mode</b> (top right).</li>
            <li>Click <b>Load unpacked</b> and pick the <code>extension</code> folder.</li>
            <li>Click the puzzle-piece icon in Chrome&apos;s toolbar and pin Tapped In, so it&apos;s easy to find.</li>
          </ol>
          <p className="muted">
            Honest note: Chrome may show a &quot;developer mode extensions&quot; warning when it starts. That&apos;s Chrome&apos;s standard message for
            anything not from the Web Store. You can close it; Tapped In keeps working.
          </p>
        </Step>
        <Step n={3} title="Get your key">
          <p className="muted">The key connects the extension to your account. Keep it private, like a password. Making a new one switches the old one off.</p>
          <KeyGenerator hasKey={hasKey} />
        </Step>
        <Step n={4} title="Paste it into the extension">
          <p>Click the Tapped In icon in Chrome&apos;s toolbar, paste the key and press <b>Save key</b>. It should say Connected.</p>
        </Step>
        <Step n={5} title="Reload x.com and open a Space">
          <p>
            Reload any open x.com tab, then join a Space. The Tapped In panel appears bottom-left and everything syncs here every few seconds.
            Keep the Space playing while it runs.
          </p>
          <p className="muted">Used an older Tapped In script before? Turn it off so reactions aren&apos;t counted twice.</p>
        </Step>
      </ol>

      <p className="text-sm muted">Something not working? <Link className="link" href="/support">Support</Link> has the common fixes.</p>
    </div>
  );
}
