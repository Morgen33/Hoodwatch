import { getUser } from "@/lib/supabase/server";
import { getEntitlement } from "@/lib/billing/entitlements";
import { foundingSpotsLeft, getStripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { LIVE_STATUSES as LIVE, PLAN_NAME, PRICE, TRIAL_DAYS } from "@/lib/billing/plans";
import { PricingCards } from "@/components/billing/PricingCards";
import { PortalButton } from "@/components/billing/PlanButton";
import { LocalTime } from "@/components/LocalTime";
import { HerEraPanel } from "@/components/herera/HerEraPanel";
import { HOLDER_HOST_PRICE } from "@/lib/herera/config";
import { HOLDER_COUPON } from "@/lib/herera/holder";

export const metadata = { title: "Plan & billing — Tapped In" };

const NOTES: Record<string, string> = {
  success: "You're in. Your trial has started, and nothing is charged until it ends.",
  canceled: "No problem, nothing was charged. Your plan didn't change.",
  already: "You already have a plan. Use Manage subscription to switch plans or cancel.",
  founding_full: "All 25 founding spots just got taken. Host is still available at the regular price.",
  not_configured: "Payments aren't switched on yet. Check back soon.",
  error: "Stripe didn't take that. Nothing was charged. Try again in a minute.",
  not_holder: "We couldn't find a HER ERA in your linked wallets just now. Link the wallet that holds it, then try again.",
  no_sub: "You don't have a live subscription to switch. Pick Host below at the holder price instead.",
  holder_host_only: `The holder price is for Host. Pro stays at its regular price.`,
  holder_founding: "You're already on the founding price, which is the same $5/month and never goes up. Nothing to change.",
  holder_applied: `Done. Host is now $${HOLDER_HOST_PRICE}/month from your next invoice, for as long as you hold a HER ERA.`,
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

  const [e, foundingLeft, { user, supabase }] = await Promise.all([getEntitlement(), foundingSpotsLeft(), getUser()]);
  const note = checkout ? NOTES[checkout] : sp.portal === "none" ? "You don't have a subscription to manage yet." : sp.portal === "error" ? "Couldn't open the billing portal. Try again in a minute." : null;

  // Founding and the HER ERA holder coupon are both $5 off Host. Read the live subscription so we don't
  // show $10 when the holder coupon is already on it (founding is already stored on the row).
  let price = e.founding ? PRICE.founding : e.billedPlan === "pro" ? PRICE.pro : PRICE.host;
  let holderPrice = false;
  if (!e.founding && price === PRICE.host && user && LIVE.includes(e.status ?? "")) {
    const stripe = getStripe();
    if (stripe) {
      try {
        const { data: sub } = await supabase
          .from("subscriptions")
          .select("stripe_subscription_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (sub?.stripe_subscription_id) {
          const s = await stripe.subscriptions.retrieve(sub.stripe_subscription_id, { expand: ["discounts"] });
          const hasHolder = (s.discounts ?? []).some((d) => {
            if (typeof d === "string") return false;
            const c = d.source?.coupon;
            return (typeof c === "string" ? c : c?.id) === HOLDER_COUPON;
          });
          if (hasHolder) {
            price = HOLDER_HOST_PRICE;
            holderPrice = true;
          }
        }
      } catch (err) {
        console.error("holder price lookup failed", err instanceof Error ? err.message : err);
      }
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <div className="eyebrow">Plan &amp; billing</div>
        <h1 className="mt-2 font-display text-4xl tracking-tight">Pay, or <em className="italic" style={{ color: "var(--accent)" }}>mint.</em></h1>
        <p className="muted mt-2">Host starts with {TRIAL_DAYS.host} free days, Pro with {TRIAL_DAYS.pro}. Cancel any time, in two clicks. Or unlock it with HER ERA below.</p>
      </div>

      {note && <div className="card text-sm">{note}</div>}

      <div className="card flex flex-wrap items-center gap-4">
        <div>
          <div className="label">Your plan</div>
          <div className="mt-1 font-display text-3xl">
            {PLAN_NAME[e.billedPlan]}
            {e.founding && <span className="pill pill-live ml-2 align-middle">founding member</span>}
            {holderPrice && <span className="pill pill-live ml-2 align-middle">HER ERA holder</span>}
            {e.comped && <span className="pill ml-2 align-middle">on the house</span>}
          </div>
          <div className="text-sm muted mt-1">
            {e.comped ? (
              "Everything is unlocked on this account."
            ) : e.mintAccess && !LIVE.includes(e.status ?? "") ? (
              <>Free with HER ERA until <LocalTime t={e.mintAccess.until} />. No card on file, nothing to cancel.</>
            ) : e.status === "trialing" && e.trialEnd ? (
              <>Free trial until <LocalTime t={e.trialEnd} />. After that it&apos;s ${price}/month{e.cancelAtPeriodEnd ? ", but you've canceled, so it won't renew." : "."}</>
            ) : e.status === "active" ? (
              <>${price}/month{e.periodEnd && <>, {e.cancelAtPeriodEnd ? "ends" : "renews"} <LocalTime t={e.periodEnd} /></>}.</>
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

      {user && <HerEraPanel userId={user.id} mintAccess={e.mintAccess} hasLiveSub={LIVE.includes(e.status ?? "")} />}

      {(e.billedPlan === "free" || (e.mintAccess && !LIVE.includes(e.status ?? ""))) && !e.comped && (
        <PricingCards signedIn foundingLeft={foundingLeft} current={e.billedPlan} />
      )}
    </div>
  );
}
