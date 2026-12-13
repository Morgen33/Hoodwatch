import Link from "next/link";
import type { Entitlement } from "@/lib/billing/entitlements";
import { getStripe } from "@/lib/billing/stripe";
import { subscriptionDetails } from "@/lib/billing/sync";
import { PRICE } from "@/lib/billing/plans";
import { LocalTime } from "@/components/LocalTime";
import { AddCardButton, SubscribeNowButton } from "./PlanButton";

/**
 * "N days left in your free trial — add a card to keep everything", on the dashboard and billing page.
 * Also covers a promo code that runs for a set time (e.g. a year). Shows nothing once a card is on file,
 * for comps and HER ERA holders, or when there's nothing ending.
 */
export async function TrialNotice({ e, showLink = false }: { e: Entitlement; showLink?: boolean }) {
  if (e.comped || !e.subscriptionId) return null;
  const trialing = e.status === "trialing" && !!e.trialEnd;
  if (!trialing && !e.freeCode) return null;
  const stripe = getStripe();
  if (!stripe) return null;
  const d = await subscriptionDetails(stripe, e.subscriptionId).catch(() => null);
  if (!d || d.hasCard) return null;
  // A HER ERA holder keeps everything anyway, so there's nothing to warn about.
  if (e.holderAccess) return null;

  let headline: React.ReactNode;
  let body: React.ReactNode;
  if (trialing) {
    const days = e.trialDaysLeft ?? 0;
    headline = days <= 0 ? "Your free trial ends today. Add a card to keep everything." : `${days} day${days === 1 ? "" : "s"} left in your free trial. Add a card to keep everything.`;
    body = (
      <>
        Your trial ends <LocalTime t={e.trialEnd!} fmt="date" />. Add a card and it carries on at ${PRICE}/month from then. If you don&apos;t,
        you go back to Free and nothing is charged.
      </>
    );
  } else if (d.freeCodeEnds) {
    const ends = new Date(d.freeCodeEnds * 1000).toISOString();
    headline = "Your promo code covers your first year.";
    body = (
      <>
        It runs until <LocalTime t={ends} fmt="date" />. To keep everything after that, add a card (${PRICE}/month from then). If you
        don&apos;t, you go back to Free and nothing is charged.
      </>
    );
  } else {
    return null;
  }

  return (
    <div className="card flex flex-wrap items-center gap-4" role="status" style={{ borderColor: "var(--accent)" }}>
      <div className="flex-1 min-w-[16rem]">
        <div className="font-bold">{headline}</div>
        <div className="text-sm muted mt-1">{body}</div>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        {trialing ? (
          <SubscribeNowButton primary>Add a card / pay now — ${PRICE}/month</SubscribeNowButton>
        ) : (
          <AddCardButton>Add a card</AddCardButton>
        )}
        {showLink && <Link className="btn" href="/dashboard/billing">Plan &amp; billing</Link>}
      </div>
    </div>
  );
}
