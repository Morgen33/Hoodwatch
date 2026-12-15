import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { FOUNDING_COUPON, planFromPrice } from "./stripe";
import { isFreeCoupon } from "./codes";
import { logEvent } from "@/lib/log";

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

  // A free promo code (100% off, forever or for a year) typed on Stripe's page during a trial: end the trial now so the plan
  // is simply active at $0. Otherwise the no-card trial would cancel itself when it ends, even though nothing is due.
  const freeCode = await hasFreeDiscount(stripe, sub);
  if (sub.status === "trialing" && freeCode) {
    // Ending the trial with "now" would otherwise follow the checkout trial setting
    // (cancel if there's no card), even though the coupon means nothing is due.
    // Switch that setting first so the $0 invoice simply pays itself and the plan stays active.
    await stripe.subscriptions.update(sub.id, {
      trial_settings: { end_behavior: { missing_payment_method: "create_invoice" } },
    });
    await stripe.subscriptions.update(sub.id, { trial_end: "now", proration_behavior: "none" });
    sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["discounts", "items.data.price"] });
  }

  // A time-limited free code (e.g. a year) has run out and the first real invoice couldn't be paid because there's no card.
  // There's nothing for Stripe to retry, so end it now: they drop cleanly to Free instead of sitting in past_due.
  if ((sub.status === "past_due" || sub.status === "unpaid") && !(await hasPaymentMethod(stripe, sub))) {
    const open = idOf(sub.latest_invoice as string | { id: string } | null);
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
    if (open) {
      const inv = await stripe.invoices.retrieve(open).catch(() => null);
      if (inv?.status === "open" && inv.id) await stripe.invoices.voidInvoice(inv.id).catch(() => null);
    }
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

  // A promo code made for one X account (or used more times than allowed) can't stay on someone else's subscription.
  const { data: prof } = await admin.from("profiles").select("x_handle").eq("id", userId).maybeSingle();
  const codeProblem = await promoProblem(stripe, sub, prof?.x_handle ?? null);
  if (codeProblem && !["canceled", "incomplete_expired"].includes(sub.status)) {
    await logEvent("promo_code_rejected", { userId, subscription: sub.id, problem: codeProblem });
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
    sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["discounts", "items.data.price"] });
  }

  // If this host already has a different, newer live subscription, don't let an old one overwrite it.
  const { data: existing } = await admin
    .from("subscriptions")
    .select("stripe_subscription_id, status, past_due_since")
    .eq("user_id", userId)
    .maybeSingle();
  const dead = ["canceled", "incomplete_expired", "unpaid"].includes(sub.status);
  if (existing?.stripe_subscription_id && existing.stripe_subscription_id !== sub.id && dead && ["trialing", "active", "past_due"].includes(existing.status)) {
    return { ok: true as const, skipped: true };
  }

  // Two live subscriptions on one customer (two checkout tabs) would bill twice. Keep one, cancel the extra, and say so in the log.
  if (customerId && ["trialing", "active", "past_due"].includes(sub.status)) {
    const dup = await cancelDuplicates(stripe, customerId, sub.id, existing?.stripe_subscription_id ?? null);
    if (dup.cancelled.includes(sub.id)) return { ok: true as const, skipped: true };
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
    free_code: freeCode,
    trial_end: iso(sub.trial_end),
    current_period_end: iso(item?.current_period_end),
    cancel_at_period_end: !!sub.cancel_at_period_end || !!sub.cancel_at,
    past_due_since:
      sub.status === "past_due"
        ? existing?.stripe_subscription_id === sub.id && existing.status === "past_due" && existing.past_due_since
          ? existing.past_due_since
          : new Date().toISOString()
        : null,
    livemode: sub.livemode,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("subscriptions").upsert(row, { onConflict: "user_id" });
  if (error) throw new Error(`Supabase upsert failed: ${error.message}`);
  return { ok: true as const, row };
}

/** True while a 100%-off discount (forever, or one that hasn't reached its end date yet) is on the subscription. */
async function hasFreeDiscount(stripe: Stripe, sub: Stripe.Subscription) {
  const now = Date.now() / 1000;
  for (const d of sub.discounts ?? []) {
    if (typeof d === "string") continue;
    if (d.end && d.end <= now) continue;
    const raw = d.source?.coupon;
    if (!raw) continue;
    const coupon = typeof raw === "string" ? await stripe.coupons.retrieve(raw).catch(() => null) : raw;
    if (coupon && isFreeCoupon(coupon)) return true;
  }
  return false;
}

/** Whether Stripe has a card it will actually charge for this subscription: the subscription's default, or the customer's. */
async function hasPaymentMethod(stripe: Stripe, sub: Stripe.Subscription) {
  if (sub.default_payment_method || sub.default_source) return true;
  const customerId = idOf(sub.customer);
  if (!customerId) return false;
  const c = await stripe.customers.retrieve(customerId).catch(() => null);
  if (!c || ("deleted" in c && c.deleted)) return false;
  const cust = c as Stripe.Customer;
  return !!(cust.invoice_settings?.default_payment_method || cust.default_source);
}

/** For the billing page: whether there's a card Stripe will charge, and when a time-limited free code ends. */
export async function subscriptionDetails(stripe: Stripe, subscriptionId: string): Promise<{ hasCard: boolean; freeCodeEnds: number | null }> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ["discounts"] }).catch(() => null);
  if (!sub) return { hasCard: false, freeCodeEnds: null };
  const now = Date.now() / 1000;
  let freeCodeEnds: number | null = null;
  for (const d of sub.discounts ?? []) {
    if (typeof d === "string" || !d.end || d.end <= now) continue;
    freeCodeEnds = d.end;
  }
  return { hasCard: await hasPaymentMethod(stripe, sub), freeCodeEnds };
}

/**
 * After a setup-mode Checkout ("Subscribe now" during a free trial): save the new card as the default and end the trial
 * on the same subscription, so Stripe charges the first month today. Idempotent: if the trial already ended, it only
 * makes sure the card is saved. Never creates a second subscription.
 */
export async function finishPayNow(stripe: Stripe, sessionId: string, userId: string) {
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["setup_intent"] });
  // Not a pay-now setup session (e.g. a plain subscribe-now subscription checkout): nothing to do here.
  if (session.mode !== "setup" || session.metadata?.intent !== "pay_now") return { ok: true as const, skipped: true as const };
  if (session.status !== "complete") return { ok: false as const };
  if (session.client_reference_id !== userId) return { ok: false as const };
  const subId = session.metadata?.subscription_id;
  const si = session.setup_intent;
  const pm = si && typeof si !== "string" ? idOf(si.payment_method) : null;
  if (!subId || !pm) return { ok: false as const };

  let sub = await stripe.subscriptions.retrieve(subId);
  if (idOf(sub.customer) !== idOf(session.customer)) return { ok: false as const };
  const customerId = idOf(sub.customer)!;
  await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: pm } });
  await stripe.subscriptions.update(subId, { default_payment_method: pm });
  if (sub.status === "trialing") {
    // A no-card trial is set to cancel itself if it ends without a payment method. The card is saved above, but switch the
    // setting anyway so ending the trial always bills the first month rather than cancelling.
    await stripe.subscriptions.update(subId, { trial_settings: { end_behavior: { missing_payment_method: "create_invoice" } } });
    sub = await stripe.subscriptions.update(subId, { trial_end: "now", proration_behavior: "none" });
  }
  await syncSubscription(stripe, subId, userId).catch((e) => console.error("pay-now sync failed", e instanceof Error ? e.message : e));
  return { ok: true as const, status: sub.status };
}

/** Why a promo code on this subscription isn't allowed for this account, or null. Looks only at codes that carry limits. */
async function promoProblem(stripe: Stripe, sub: Stripe.Subscription, handle: string | null): Promise<string | null> {
  for (const d of sub.discounts ?? []) {
    if (typeof d === "string") continue;
    const promoId = idOf((d as unknown as { promotion_code?: string | { id: string } | null }).promotion_code);
    if (!promoId) continue;
    const promo = await stripe.promotionCodes.retrieve(promoId).catch(() => null);
    if (!promo) continue;
    const forHandle = String(promo.metadata?.x_handle ?? "").trim().replace(/^@/, "").toLowerCase();
    if (forHandle && forHandle !== String(handle ?? "").toLowerCase()) return "code is for a different account";
    if (promo.max_redemptions && promo.times_redeemed > promo.max_redemptions) return "code used more times than allowed";
  }
  return null;
}

/** Cancels every live subscription on the customer except one. Keeps the one already saved for the host, else the oldest. */
export async function cancelDuplicates(stripe: Stripe, customerId: string, current: string, savedId: string | null) {
  const list = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  const live = list.data.filter((s) => ["trialing", "active", "past_due"].includes(s.status));
  if (live.length < 2) return { cancelled: [] as string[] };
  const keep = live.find((s) => s.id === savedId) ?? [...live].sort((a, b) => a.created - b.created)[0];
  const cancelled: string[] = [];
  for (const s of live) {
    if (s.id === keep.id) continue;
    await stripe.subscriptions.cancel(s.id, { invoice_now: false, prorate: false });
    cancelled.push(s.id);
  }
  await logEvent("duplicate_subscription_cancelled", { customerId, kept: keep.id, cancelled, triggeredBy: current });
  return { cancelled };
}
