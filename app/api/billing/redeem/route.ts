import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { getStripe, priceId } from "@/lib/billing/stripe";
import { ensureCustomer } from "@/lib/billing/customer";
import { checkCode, isRedeemableFreeCoupon } from "@/lib/billing/codes";
import { syncSubscription } from "@/lib/billing/sync";
import { LIVE_STATUSES, TRIAL_DAYS } from "@/lib/billing/plans";
import { allow, clientIp } from "@/lib/ratelimit";

// Code guessing brake: per account and per IP, counted on every attempt (right or wrong).
const PER_USER = { max: 8, windowSeconds: 60 * 60 };
const PER_IP = { max: 20, windowSeconds: 60 * 60 };

// Kept for old links and forms only; the site no longer shows a separate code box. Codes are typed into Stripe Checkout
// (or pre-applied from a ?promo= link by /api/billing/checkout). A free code (100% off, forever or for a set time) unlocks
// right here with no card; anything less than free goes to Stripe Checkout with the code already applied.
async function handle(req: Request, typed: string) {
  const origin = new URL(req.url).origin;
  const code = typed.trim().slice(0, 64);
  const back = (q: string) =>
    NextResponse.redirect(`${origin}/dashboard/billing?${q}${code ? `&promo=${encodeURIComponent(code)}` : ""}`, 303);

  const { supabase, user } = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/?signin=1#pricing`, 303);
  if (!code) return back("code=empty");

  const [userOk, ipOk] = await Promise.all([
    allow(`redeem:user:${user.id}`, PER_USER.max, PER_USER.windowSeconds),
    allow(`redeem:ip:${clientIp(req)}`, PER_IP.max, PER_IP.windowSeconds),
  ]);
  if (!userOk || !ipOk) return back("code=slow");

  const stripe = getStripe();
  if (!stripe) return back("checkout=not_configured");

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("stripe_customer_id, stripe_subscription_id, status, comped")
    .eq("user_id", user.id)
    .maybeSingle();
  if (sub?.comped || (sub?.stripe_subscription_id && LIVE_STATUSES.includes(sub.status))) return back("checkout=already");

  try {
    const check = await checkCode(stripe, code);
    if (!check.ok) return back(`code=${check.problem}`);
    const { promo, coupon } = check;
    // A code made for one X account (metadata x_handle on the promotion code) only works for that account.
    const forHandle = String(promo.metadata?.x_handle ?? "").trim().replace(/^@/, "").toLowerCase();
    if (forHandle) {
      const { data: profile } = await supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle();
      if (String(profile?.x_handle ?? "").toLowerCase() !== forHandle) return back("code=notyours");
    }
    const plan = "pro" as const;
    const customerId = await ensureCustomer(stripe, supabase, user, sub?.stripe_customer_id, plan);
    const price = await priceId(stripe);

    if (isRedeemableFreeCoupon(coupon)) {
      // $0 while the code lasts: the first invoice is $0 and pays itself, so the plan is active straight away.
      const created = await stripe.subscriptions.create({
        customer: customerId,
        items: [{ price }],
        discounts: [{ promotion_code: promo.id }],
        metadata: { user_id: user.id, plan, code: promo.code },
      });
      await syncSubscription(stripe, created.id, user.id);
      return NextResponse.redirect(`${origin}/dashboard/billing?checkout=code#connect`, 303);
    }

    const useTrial = !sub?.stripe_subscription_id;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      discounts: [{ promotion_code: promo.id }],
      payment_method_collection: "if_required",
      subscription_data: {
        ...(useTrial
          ? { trial_period_days: TRIAL_DAYS, trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } } }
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
    console.error("redeem failed", e instanceof Error ? e.message : String(e));
    return back("checkout=error");
  }
}

export async function POST(req: Request) {
  const sentFrom = req.headers.get("origin");
  if (sentFrom && sentFrom !== new URL(req.url).origin) return new Response("Bad origin", { status: 403 });
  const form = await req.formData().catch(() => null);
  // "promo" is what older plan forms called it; the checkout route forwards those posts here unchanged.
  return handle(req, String(form?.get("code") ?? form?.get("promo") ?? ""));
}
