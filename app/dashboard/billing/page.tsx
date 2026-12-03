import { getUser } from "@/lib/supabase/server";
import { getEntitlement } from "@/lib/billing/entitlements";
import { foundingSpotsLeft, getStripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { LIVE_STATUSES as LIVE, PLAN_NAME, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";
import { PricingCards } from "@/components/billing/PricingCards";
import { PortalButton } from "@/components/billing/PlanButton";
import { LocalTime } from "@/components/LocalTime";
import { HerEraPanel } from "@/components/herera/HerEraPanel";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshHolder } from "@/lib/herera/holder";

export const metadata = { title: "Plan & billing — Tapped In" };

const NOTES: Record<string, string> = {
  success: "You're in. Your trial has started, and nothing is charged until it ends.",
  canceled: "No problem, nothing was charged. Your plan didn't change.",
  already: "You already have a plan. Use Manage subscription to switch plans or cancel.",
  founding_full: "All 25 founding spots just got taken. Host is still available at the regular price.",
  not_configured: "Payments aren't switched on yet. Check back soon.",
  error: "Stripe didn't take that. Nothing was charged. Try again in a minute.",
};

export default async function Billing({ searchParams }: PageProps<"/dashboard/billing">) {
  const sp = await searchParams;
  const checkout = typeof sp.checkout === "string" ? sp.checkout : null;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id : null;

  // Coming back from Checkout: copy the new subscription over right away instead of waiting for the webhook.
  if (checkout === "success" && sessionId) {
    const stripe = getStripe();
    const { user } = await getUser();
    if (stripe && user) {
      try {
        const s = await stripe.checkout.sessions.retrieve(sessionId);
        if (s.client_reference_id === user.id && s.subscription) {
          await syncSubscription(stripe, typeof s.subscription === "string" ? s.subscription : s.subscription.id, user.id);
        }
      } catch (e) {
        console.error("post-checkout sync failed", e instanceof Error ? e.message : e);
      }
    }
  }

  const { user } = await getUser();
  // Re-check holdings on every billing visit so access drops as soon as they sell, not just on the daily cron.
  if (user && createAdminClient()) {
    await refreshHolder(user.id).catch((e) => console.error("holder refresh failed", e instanceof Error ? e.message : e));
  }

  const [e, foundingLeft] = await Promise.all([getEntitlement(), foundingSpotsLeft()]);
  const note = checkout ? NOTES[checkout] : sp.portal === "none" ? "You don't have a subscription to manage yet." : sp.portal === "error" ? "Couldn't open the billing portal. Try again in a minute." : null;
  const price = e.founding ? PRICE.founding : e.paidPlan === "pro" ? PRICE.pro : PRICE.host;
  const holderOnly = !!e.holderAccess && !LIVE.includes(e.status ?? "") && !e.comped;

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow">Plan &amp; billing</div>
        <h1 className="mt-2 font-display text-4xl tracking-tight">Pay, or <em className="italic" style={{ color: "var(--accent)" }}>hold HER ERA.</em></h1>
        <p className="muted mt-2">Host starts with {TRIAL_DAYS.host} free days, Pro with {TRIAL_DAYS.pro}. Cancel any time, in two clicks. Or hold a HER ERA and Host is free; hold three and Pro is free.</p>
      </div>

      {note && <div className="card text-sm">{note}</div>}

      <div className="card flex flex-wrap items-center gap-4">
        <div>
          <div className="label">Your plan</div>
          <div className="mt-1 font-display text-3xl">
            {PLAN_NAME[e.billedPlan]}
            {e.founding && <span className="pill pill-live ml-2 align-middle">founding member</span>}
            {e.holderAccess && <span className="pill pill-live ml-2 align-middle">HER ERA</span>}
            {e.comped && <span className="pill ml-2 align-middle">on the house</span>}
          </div>
          <div className="text-sm muted mt-1">
            {e.comped ? (
              "Everything is unlocked on this account."
            ) : holderOnly ? (
              <>{e.holderAccess!.plan === "pro" ? "Pro" : "Host"} is free with your {e.holderAccess!.held} HER ERA, for as long as you hold {e.holderAccess!.plan === "pro" ? "at least three" : "at least one"}. No card on file, nothing to cancel.</>
            ) : e.status === "trialing" && e.trialEnd ? (
              <>Free trial until <LocalTime t={e.trialEnd} />. After that it&apos;s ${price}/month{e.cancelAtPeriodEnd ? ", but you've canceled, so it won't renew." : "."}</>
            ) : e.status === "active" ? (
              <>${price}/month{e.periodEnd && <>, {e.cancelAtPeriodEnd ? "ends" : "renews"} <LocalTime t={e.periodEnd} /></>}{e.holderAccess?.plan === "pro" && e.paidPlan !== "pro" ? ". Pro is free with your HER ERA." : "."}</>
            ) : e.status === "past_due" ? (
              "Your last payment didn't go through. Update your card to keep your plan."
            ) : (
              "Live tracking and your last 3 Spaces."
            )}
          </div>
          {!e.enforced && (
            <div className="text-xs muted mt-2">Heads up: the paywall isn&apos;t switched on yet, so every feature is open for now.</div>
          )}
        </div>
        {e.customerId && (
          <div className="ml-auto">
            <PortalButton>{e.status === "trialing" || e.status === "active" || e.status === "past_due" ? "Change plan, card or cancel" : "Billing history"}</PortalButton>
          </div>
        )}
      </div>

      {user && <HerEraPanel userId={user.id} holderAccess={e.holderAccess} />}

      {!LIVE.includes(e.status ?? "") && !e.comped && (
        <PricingCards signedIn foundingLeft={foundingLeft} current={e.paidPlan} />
      )}
    </div>
  );
}
