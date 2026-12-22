import Link from "next/link";
import { FREE_SPACE_LIMIT, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";
import { PlanButton, SubscribeNowButton } from "./PlanButton";

/** On the dashboard for anyone on Free: what Free is, and how to get everything. */
export function FirstRunCard({ hasKey, trialAvailable = true }: { hasKey: boolean; trialAvailable?: boolean }) {
  return (
    <section className="card space-y-4" style={{ borderColor: "color-mix(in srgb, var(--accent) 55%, transparent)" }}>
      <div>
        <div className="eyebrow">You&apos;re on Free</div>
        <h2 className="mt-1 font-display text-2xl tracking-tight">Free shows live emoji totals and your last {FREE_SPACE_LIMIT} Spaces.</h2>
        <p className="text-sm muted mt-1">
          The leaderboard and who-reacted feed in the extension, giveaways, Post to Jumbotron, your full history, recaps, allowlists and
          sponsor reports come with the full plan. Subscribe, use a promo code, or hold one HER ERA:
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl p-4 space-y-3" style={{ background: "var(--panel-2)" }}>
          <div className="font-bold">Subscribe: ${PRICE}/month</div>
          <p className="text-sm muted">
            {trialAvailable
              ? `Try it free for ${TRIAL_DAYS} days, no card needed. Want to skip the trial? Subscribe now.`
              : "Your free trial has been used, so this starts a paid month today."}{" "}
            Got a promo code? Enter it on your <Link className="link" href="/dashboard/billing#promo">Plan &amp; billing</Link> page.
          </p>
          {trialAvailable && <PlanButton primary>Start {TRIAL_DAYS} days free</PlanButton>}
          <SubscribeNowButton primary={!trialAvailable}>{trialAvailable ? "Or subscribe" : "Subscribe"} now — ${PRICE}/month</SubscribeNowButton>
        </div>
        <div className="rounded-xl p-4 space-y-3" style={{ background: "var(--panel-2)" }}>
          <div className="font-bold">Hold one HER ERA</div>
          <p className="text-sm muted">Link the wallet that holds it and everything is free for as long as you keep it.</p>
          <Link className="btn w-full justify-center" href="/dashboard/billing#mint">Link my wallet</Link>
        </div>
      </div>
      {!hasKey && (
        <p className="text-xs muted">
          Haven&apos;t set up the extension yet? <Link className="link" href="/dashboard/extension">Start here</Link>. It works on Free too.
        </p>
      )}
    </section>
  );
}
