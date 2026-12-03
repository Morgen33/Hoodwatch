import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { getStripe } from "@/lib/billing/stripe";

// Sends the host to Stripe's customer portal to change plan, update their card or cancel.
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.redirect(`${origin}/`, 303);
  const stripe = getStripe();
  if (!stripe) return NextResponse.redirect(`${origin}/dashboard/billing?checkout=not_configured`, 303);

  const { data: sub } = await supabase.from("subscriptions").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  if (!sub?.stripe_customer_id) return NextResponse.redirect(`${origin}/dashboard/billing?portal=none`, 303);

  try {
    // Our portal setup (cancel at period end, update card, switch Host/Pro) is tagged metadata.app = "tappedin".
    // STRIPE_PORTAL_CONFIGURATION overrides it; with neither, Stripe's default portal settings are used.
    let configuration = process.env.STRIPE_PORTAL_CONFIGURATION || null;
    if (!configuration) {
      const { data } = await stripe.billingPortal.configurations.list({ active: true, limit: 20 });
      configuration = data.find((c) => c.metadata?.app === "tappedin")?.id ?? null;
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${origin}/dashboard/billing`,
      ...(configuration ? { configuration } : {}),
    });
    return NextResponse.redirect(session.url, 303);
  } catch (e) {
    console.error("portal failed", e instanceof Error ? e.message : e);
    return NextResponse.redirect(`${origin}/dashboard/billing?portal=error`, 303);
  }
}
