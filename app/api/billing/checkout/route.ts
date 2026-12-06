import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { getStripe, priceIdFor } from "@/lib/billing/stripe";
import { ensureCustomer } from "@/lib/billing/customer";
import { LIVE_STATUSES, TRIAL_DAYS, type PaidPlan } from "@/lib/billing/plans";

// The "Pay" path: Stripe Checkout for Host or Pro, with a free trial the first time.
// Codes have their own path (/api/billing/redeem), but anyone who types a code on Stripe's page still gets it:
// payment_method_collection "if_required" means Checkout only asks for a card when something is actually due,
// so a 100%-off code needs no card. The same setting means trials start without a card; if none is added before
// the trial ends, the subscription cancels and they drop back to Free (nothing is ever charged without a card).
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/dashboard/billing?${q}`, 303);
  const form = await req.formData().catch(() => null);
  const plan: PaidPlan = String(form?.get("plan") ?? "host") === "pro" ? "pro" : "host";

  // Old pages posted a code with the plan. Send it down the code path so it's checked properly first.
  const promoText = String(form?.get("promo") ?? "").trim();
  // 307 keeps it a POST with the same form body.
  if (promoText) return NextResponse.redirect(`${origin}/api/billing/redeem`, 307);

  const { supabase, user } = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/?signin=1#pricing`, 303);

  const stripe = getStripe();
  if (!stripe) return back("checkout=not_configured");

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, status, comped")
    .eq("user_id", user.id)
    .maybeSingle();

  if (sub?.comped) return back("checkout=already");
  // Already paying or trialing: plan changes and cancellations happen in the customer portal.
  if (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status)) return back("checkout=already");

  try {
    const customerId = await ensureCustomer(stripe, supabase, user, sub?.stripe_customer_id, plan);
    // One free trial per host: anyone who has had a subscription before goes straight to paid.
    const useTrial = !sub?.stripe_subscription_id;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: await priceIdFor(stripe, plan), quantity: 1 }],
      allow_promotion_codes: true,
      payment_method_collection: "if_required",
      subscription_data: {
        ...(useTrial
          ? { trial_period_days: TRIAL_DAYS[plan], trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } } }
          : {}),
        metadata: { user_id: user.id, plan },
      },
      metadata: { user_id: user.id, plan },
      integration_identifier: "tappedin-subscribe-qhvzmtra",
      success_url: `${origin}/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard/billing?checkout=canceled`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    console.error("checkout failed", e instanceof Error ? e.message : String(e));
    return back("checkout=error");
  }
}
