import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getUser } from "@/lib/supabase/server";
import { getStripe } from "@/lib/billing/stripe";
import { LIVE_STATUSES } from "@/lib/billing/plans";
import { syncSubscription } from "@/lib/billing/sync";
import { HOLDER_COUPON, refreshHolder } from "@/lib/herera/holder";

// Moves an existing Host subscription onto the HER ERA holder price. Form POST from Plan & billing.
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const back = (q: string) => NextResponse.redirect(`${origin}/dashboard/billing?${q}#mint`, 303);
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/`, 303);
  const stripe = getStripe();
  if (!stripe) return back("checkout=not_configured");

  const h = await refreshHolder(user.id).catch(() => null);
  if (!h?.holder) return back("checkout=not_holder");

  const { data: sub } = await supabase.from("subscriptions").select("stripe_subscription_id, status, plan, founding").eq("user_id", user.id).maybeSingle();
  if (!sub?.stripe_subscription_id || !LIVE_STATUSES.includes(sub.status)) return back("checkout=no_sub");
  if (sub.plan !== "host") return back("checkout=holder_host_only");
  if (sub.founding) return back("checkout=holder_founding");

  try {
    const s = await stripe.subscriptions.retrieve(sub.stripe_subscription_id, { expand: ["discounts"] });
    const list = (s.discounts ?? []).filter((d): d is Stripe.Discount => typeof d !== "string");
    const has = list.some((d) => (typeof d.source?.coupon === "string" ? d.source.coupon : d.source?.coupon?.id) === HOLDER_COUPON);
    if (!has) await stripe.subscriptions.update(s.id, { discounts: [...list.map((d) => ({ discount: d.id })), { coupon: HOLDER_COUPON }] });
    await syncSubscription(stripe, s.id, user.id).catch(() => null);
    return back("checkout=holder_applied");
  } catch (e) {
    console.error("holder price failed", e instanceof Error ? e.message : e);
    return back("checkout=error");
  }
}
