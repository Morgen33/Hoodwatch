import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getUser } from "@/lib/supabase/server";
import { getStripe, priceId } from "@/lib/billing/stripe";
import { ensureCustomer } from "@/lib/billing/customer";
import { checkCode, isRedeemableFreeCoupon } from "@/lib/billing/codes";
import { CARD_UP_FRONT, LIVE_STATUSES, TRIAL_DAYS } from "@/lib/billing/plans";
import { allow, clientIp } from "@/lib/ratelimit";

// The one way to subscribe: Stripe Checkout for the Tapped In plan, with a free trial the first time.
//
// Promo codes are typed into Stripe's own "Add promotion code" box (allow_promotion_codes). A ?promo= link pre-applies
// its code instead, so the person lands on Checkout with it already on.
//
// Cards: CARD_UP_FRONT (lib/billing/plans.ts) is the single switch.
//  - false (default): payment_method_collection "if_required". The trial starts with no card; if none is added before it
//    ends, the subscription cancels and they're back on Free. Nothing is ever charged without a card.
//  - true: "always", so the card is charged when the trial ends.
// A 100%-off code must never need a card either way: a pre-applied free code always uses "if_required" with no trial,
// and mode=code (the "Got a promo code?" link shown only when CARD_UP_FRONT is on) opens Checkout with "if_required" and
// no trial, so a typed free code costs $0 and needs no card, while anything else is due today and needs a card.
// mode=now ("Subscribe now — $10/month") opens the same Checkout with no trial, so the first month is paid today. Promo
// codes still work there. If the person is already in a trial, mode=now opens a setup-mode Checkout to save a card, and
// finishPayNow() ends the trial on that same subscription so the first month is charged once.
// POST starts checkout. GET never changes anything: signed out it goes to X sign-in and comes back; signed in it shows a one-button
// confirm page that POSTs (so "Start free trial" can carry through X sign-in, and no link or image on another site can start a checkout).

const PER_USER = { max: 8, windowSeconds: 60 * 60 };
const PER_IP = { max: 20, windowSeconds: 60 * 60 };

async function start(req: Request, input: { promo: string; mode: string }) {
  const origin = new URL(req.url).origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/dashboard/billing?${q}`, 303);

  const { supabase, user } = await getUser();
  if (!user) {
    const q = new URLSearchParams();
    if (input.promo) q.set("promo", input.promo);
    if (input.mode === "now") q.set("mode", "now");
    const next = `/api/billing/checkout${q.toString() ? `?${q}` : ""}`;
    return NextResponse.redirect(`${origin}/?signin=1&next=${encodeURIComponent(next)}#pricing`, 303);
  }

  const stripe = getStripe();
  if (!stripe) return back("checkout=not_configured");

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, status, comped, free_code")
    .eq("user_id", user.id)
    .maybeSingle();

  const payNow = input.mode === "now";
  if (sub?.comped) return back("checkout=already");
  // In a free trial and asking to pay now: collect a card in Stripe Checkout (setup mode) and turn this trial into a paid
  // subscription. No second subscription is created, so nobody is billed twice.
  if (payNow && sub?.stripe_subscription_id && sub.status === "trialing" && !sub.free_code) {
    try {
      const stripeCustomer = sub.stripe_customer_id;
      if (!stripeCustomer) return back("checkout=error");
      const session = await stripe.checkout.sessions.create({
        mode: "setup",
        customer: stripeCustomer,
        client_reference_id: user.id,
        currency: "usd",
        metadata: { user_id: user.id, intent: "pay_now", subscription_id: sub.stripe_subscription_id },
        success_url: `${origin}/dashboard/billing?checkout=paid&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/dashboard/billing?checkout=canceled`,
      });
      return NextResponse.redirect(session.url!, 303);
    } catch (e) {
      console.error("pay-now setup failed", e instanceof Error ? e.message : String(e));
      return back("checkout=error");
    }
  }
  // Already paying or trialing: changes and cancellations happen in the customer portal.
  if (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status)) return back("checkout=already");

  try {
    // A ?promo= link: check the code and put it on Checkout for them. If it doesn't check out, they still get Checkout
    // with the promotion code box, so they can see Stripe's own message or type another.
    let preApplied: { promo: Stripe.PromotionCode; free: boolean } | null = null;
    const typed = input.promo.trim().slice(0, 64);
    if (typed) {
      const [userOk, ipOk] = await Promise.all([
        allow(`redeem:user:${user.id}`, PER_USER.max, PER_USER.windowSeconds),
        allow(`redeem:ip:${clientIp(req)}`, PER_IP.max, PER_IP.windowSeconds),
      ]);
      if (userOk && ipOk) {
        const check = await checkCode(stripe, typed);
        if (check.ok) {
          // A code made for one X account (metadata x_handle on the promotion code) is only pre-applied for that account.
          const forHandle = String(check.promo.metadata?.x_handle ?? "").trim().replace(/^@/, "").toLowerCase();
          let mine = true;
          if (forHandle) {
            const { data: profile } = await supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle();
            mine = String(profile?.x_handle ?? "").toLowerCase() === forHandle;
          }
          if (mine) preApplied = { promo: check.promo, free: isRedeemableFreeCoupon(check.coupon) };
        }
      }
    }

    const customerId = await ensureCustomer(stripe, supabase, user, sub?.stripe_customer_id, "pro");
    const codeMode = input.mode === "code";
    const free = !!preApplied?.free;
    // One free trial per person, and none when a free code covers it or when they came to type a code.
    const useTrial = !payNow && !sub?.stripe_subscription_id && !free && !codeMode;
    const collection: "if_required" | "always" = free || codeMode || !CARD_UP_FRONT ? "if_required" : "always";

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: await priceId(stripe), quantity: 1 }],
      // Stripe allows either a pre-applied discount or the promotion code box, not both.
      ...(preApplied ? { discounts: [{ promotion_code: preApplied.promo.id }] } : { allow_promotion_codes: true }),
      payment_method_collection: collection,
      subscription_data: {
        ...(useTrial
          ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } } }
          : {}),
        metadata: { user_id: user.id, plan: "pro", ...(preApplied ? { code: preApplied.promo.code } : {}) },
      },
      metadata: { user_id: user.id, plan: "pro" },
      integration_identifier: "tappedin-subscribe-qhvzmtra",
      success_url: `${origin}/dashboard/billing?checkout=${useTrial ? "success" : "paid"}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard/billing?checkout=canceled`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    console.error("checkout failed", e instanceof Error ? e.message : String(e));
    return back("checkout=error");
  }
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new Response("Bad origin", { status: 403 });
  const form = await req.formData().catch(() => null);
  return start(req, { promo: String(form?.get("promo") ?? form?.get("code") ?? ""), mode: String(form?.get("mode") ?? "") });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const promo = (q.get("promo") ?? "").slice(0, 64);
  const mode = q.get("mode") ?? "";
  const origin = new URL(req.url).origin;
  const { user } = await getUser();
  if (!user) {
    const next = new URLSearchParams();
    if (promo) next.set("promo", promo);
    if (mode === "now") next.set("mode", "now");
    const to = `/api/billing/checkout${next.toString() ? `?${next}` : ""}`;
    return NextResponse.redirect(`${origin}/?signin=1&next=${encodeURIComponent(to)}#pricing`, 303);
  }
  const label = mode === "now" ? "Continue to checkout" : "Continue";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tapped In: continue</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#160509;color:#f8f2ef;font:16px system-ui,sans-serif}main{max-width:26rem;padding:2rem;text-align:center}button{background:#f2a39a;color:#160509;border:0;border-radius:999px;padding:.8rem 1.6rem;font-weight:700;font-size:1rem;cursor:pointer}p{color:#c3a9a6}</style></head>
<body><main><h1>Tapped In</h1><p>${mode === "now" ? "Subscribe now: $10/month, billed through Stripe." : "Start your 14-day free trial. No card needed."}${promo ? " Your promo code is filled in." : ""}</p>
<form method="post" action="/api/billing/checkout"><input type="hidden" name="promo" value="${esc(promo)}"><input type="hidden" name="mode" value="${esc(mode)}"><button type="submit">${label}</button></form>
<p><a style="color:#f2a39a" href="/dashboard/billing">Back to Plan &amp; billing</a></p></main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
