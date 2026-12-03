import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findActivePromotionCode, getStripe, isFreeForeverCoupon, priceIdFor } from "@/lib/billing/stripe";
import { LIVE_STATUSES, TRIAL_DAYS, type PaidPlan } from "@/lib/billing/plans";

// Starts Stripe Checkout for Host or Pro. Form POST from the pricing cards / billing page.
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/dashboard/billing?${q}`, 303);
  const form = await req.formData().catch(() => null);
  const choice = String(form?.get("plan") ?? "host");
  const plan: PaidPlan = choice === "pro" ? "pro" : "host";
  const promoText = String(form?.get("promo") ?? "").trim();

  const { supabase, user } = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/?signin=1#pricing`, 303);

  const stripe = getStripe();
  if (!stripe) return back("checkout=not_configured");

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, status")
    .eq("user_id", user.id)
    .maybeSingle();

  // Already paying or trialing: plan changes and cancellations happen in the customer portal.
  if (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status)) return back("checkout=already");

  try {
    // One Stripe customer per host, tagged with their Supabase user id.
    let customerId = sub?.stripe_customer_id ?? null;
    if (!customerId) {
      const { data: profile } = await supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle();
      const found = await stripe.customers.search({ query: `metadata['user_id']:'${user.id}'`, limit: 1 }).catch(() => null);
      customerId =
        found?.data[0]?.id ??
        (
          await stripe.customers.create({
            email: user.email || undefined,
            name: profile?.x_handle ? `@${profile.x_handle}` : undefined,
            metadata: { user_id: user.id, x_handle: profile?.x_handle ?? "" },
          })
        ).id;
      const admin = createAdminClient();
      if (admin) {
        await admin
          .from("subscriptions")
          .upsert({ user_id: user.id, stripe_customer_id: customerId, plan, status: "incomplete" }, { onConflict: "user_id" });
      }
    }

    // Promo codes that cover the whole price have to be attached when the session is created.
    // Typing them into Checkout's own box later still leaves the card form up.
    // payment_method_collection: if_required is only safe then — using it on every
    // session would also skip the card for regular paid trials.
    let promotionCodeId: string | undefined;
    let freeForever = false;
    if (promoText) {
      const foundPromo = await findActivePromotionCode(stripe, promoText);
      if (!foundPromo) return back("checkout=bad_code");
      promotionCodeId = foundPromo.promo.id;
      freeForever = isFreeForeverCoupon(foundPromo.coupon);
    }

    // One free trial per host: anyone who has had a subscription before goes straight to paid.
    // A 100%-off-forever code skips the trial so the plan is active immediately and nothing is due later.
    const hadTrial = !!sub?.stripe_subscription_id;
    const useTrial = !hadTrial && !freeForever;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: await priceIdFor(stripe, plan), quantity: 1 }],
      ...(promotionCodeId
        ? {
            discounts: [{ promotion_code: promotionCodeId }],
            ...(freeForever ? { payment_method_collection: "if_required" as const } : {}),
          }
        : { allow_promotion_codes: true }),
      subscription_data: {
        ...(useTrial ? { trial_period_days: TRIAL_DAYS[plan] } : {}),
        metadata: { user_id: user.id, plan },
      },
      metadata: { user_id: user.id, plan },
      integration_identifier: "tappedin-subscribe-qhvzmtra",
      success_url: `${origin}/dashboard/billing?checkout=${freeForever ? "free" : "success"}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard/billing?checkout=canceled`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("checkout failed", msg);
    return back("checkout=error");
  }
}
