import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { FOUNDING_COUPON, foundingSpotsLeft, getStripe, priceIdFor } from "@/lib/billing/stripe";
import { LIVE_STATUSES, TRIAL_DAYS, type PaidPlan } from "@/lib/billing/plans";
import { HOLDER_COUPON, refreshHolder } from "@/lib/herera/holder";

// Starts Stripe Checkout for Host, Pro or the founding Host price. Form POST from the pricing cards / billing page.
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/dashboard/billing?${q}`, 303);
  const form = await req.formData().catch(() => null);
  const choice = String(form?.get("plan") ?? "host");
  const founding = choice === "founding";
  const holderPrice = choice === "holder";
  const plan: PaidPlan = choice === "pro" ? "pro" : "host";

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

  // Holder price: check the chain right now rather than trusting an old reading.
  if (holderPrice) {
    const h = await refreshHolder(user.id).catch(() => null);
    if (!h?.holder) return back("checkout=not_holder");
  }

  if (founding) {
    const left = await foundingSpotsLeft();
    if (left === 0) return back("checkout=founding_full");
  }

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

    // One free trial per host: anyone who has had a subscription before goes straight to paid.
    const hadTrial = !!sub?.stripe_subscription_id;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: await priceIdFor(stripe, plan), quantity: 1 }],
      ...(founding
        ? { discounts: [{ coupon: FOUNDING_COUPON }] }
        : holderPrice
          ? { discounts: [{ coupon: HOLDER_COUPON }] }
          : { allow_promotion_codes: true }),
      subscription_data: {
        ...(hadTrial ? {} : { trial_period_days: TRIAL_DAYS[plan] }),
        metadata: { user_id: user.id, plan, founding: founding ? "true" : "false", her_era_holder: holderPrice ? "true" : "false" },
      },
      metadata: { user_id: user.id, plan, founding: founding ? "true" : "false", her_era_holder: holderPrice ? "true" : "false" },
      integration_identifier: "tappedin-subscribe-qhvzmtra",
      success_url: `${origin}/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard/billing?checkout=canceled`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("checkout failed", msg);
    // Stripe refuses the coupon once all 25 founding redemptions are used.
    if (founding && /coupon|redemption|max/i.test(msg)) return back("checkout=founding_full");
    return back("checkout=error");
  }
}
