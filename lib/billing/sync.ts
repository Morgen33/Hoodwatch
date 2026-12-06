import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { FOUNDING_COUPON, planFromPrice } from "./stripe";
import { isFreeForever } from "./codes";

const iso = (s: number | null | undefined) => (s ? new Date(s * 1000).toISOString() : null);
const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

/**
 * Copies a Stripe subscription onto the host's row in public.subscriptions.
 * Always re-fetches the subscription from Stripe, so out-of-order webhooks can't write stale data.
 */
export async function syncSubscription(stripe: Stripe, subscriptionId: string, userIdHint?: string | null) {
  const admin = createAdminClient();
  if (!admin) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");

  let sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["discounts", "items.data.price"] });

  // A free-forever code typed on Stripe's page during a trial: end the trial now so the plan is simply active at $0.
  // Otherwise the no-card trial would cancel itself when it ends, even though nothing is ever due.
  const freeForever = await hasFreeForeverDiscount(stripe, sub);
  if (sub.status === "trialing" && freeForever) {
    // Ending the trial with "now" would otherwise follow the checkout trial setting
    // (cancel if there's no card), even though the coupon means nothing is due.
    // Switch that setting first so the $0 invoice simply pays itself and the plan stays active.
    await stripe.subscriptions.update(sub.id, {
      trial_settings: { end_behavior: { missing_payment_method: "create_invoice" } },
    });
    await stripe.subscriptions.update(sub.id, { trial_end: "now", proration_behavior: "none" });
    sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["discounts", "items.data.price"] });
  }
  const customerId = idOf(sub.customer);

  let userId = userIdHint || sub.metadata?.user_id || null;
  if (!userId && customerId) {
    const { data } = await admin.from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
    userId = data?.user_id ?? null;
  }
  if (!userId && customerId) {
    const c = await stripe.customers.retrieve(customerId);
    if (!("deleted" in c && c.deleted)) userId = (c as Stripe.Customer).metadata?.user_id ?? null;
  }
  if (!userId) return { ok: false as const, reason: "no user for subscription" };

  // If this host already has a different, newer live subscription, don't let an old one overwrite it.
  const { data: existing } = await admin
    .from("subscriptions")
    .select("stripe_subscription_id, status")
    .eq("user_id", userId)
    .maybeSingle();
  const dead = ["canceled", "incomplete_expired", "unpaid"].includes(sub.status);
  if (existing?.stripe_subscription_id && existing.stripe_subscription_id !== sub.id && dead && ["trialing", "active", "past_due"].includes(existing.status)) {
    return { ok: true as const, skipped: true };
  }

  const item = sub.items.data[0];
  const price = item?.price as Stripe.Price | undefined;
  const plan = planFromPrice(price) ?? (sub.metadata?.plan === "pro" ? "pro" : "host");
  const founding = (sub.discounts ?? []).some((d) => {
    if (typeof d === "string") return false;
    return idOf(d.source?.coupon ?? null) === FOUNDING_COUPON;
  });

  const row = {
    user_id: userId,
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    plan,
    status: sub.status,
    price_id: price?.id ?? null,
    founding,
    free_code: freeForever,
    trial_end: iso(sub.trial_end),
    current_period_end: iso(item?.current_period_end),
    cancel_at_period_end: !!sub.cancel_at_period_end || !!sub.cancel_at,
    livemode: sub.livemode,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("subscriptions").upsert(row, { onConflict: "user_id" });
  if (error) throw new Error(`Supabase upsert failed: ${error.message}`);
  return { ok: true as const, row };
}

async function hasFreeForeverDiscount(stripe: Stripe, sub: Stripe.Subscription) {
  for (const d of sub.discounts ?? []) {
    if (typeof d === "string") continue;
    const raw = d.source?.coupon;
    if (!raw) continue;
    const coupon = typeof raw === "string" ? await stripe.coupons.retrieve(raw).catch(() => null) : raw;
    if (coupon && isFreeForever(coupon)) return true;
  }
  return false;
}
