import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/billing/stripe";
import { syncSubscription } from "@/lib/billing/sync";
import { logEvent } from "@/lib/log";

export const maxDuration = 60;

// Daily: re-read every live subscription from Stripe, so a missed webhook (cancel, trial end, failed renewal) can't leave
// someone on the plan, or off it, for long. Vercel Cron sends "Authorization: Bearer $CRON_SECRET"; without it this does nothing.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const stripe = getStripe();
  const db = createAdminClient();
  if (!stripe || !db) return NextResponse.json({ skipped: "billing not configured" });

  const { data } = await db
    .from("subscriptions")
    .select("user_id, stripe_subscription_id")
    .in("status", ["trialing", "active", "past_due", "incomplete"])
    .eq("comped", false)
    .not("stripe_subscription_id", "is", null)
    .order("updated_at", { ascending: true })
    .limit(200);

  let checked = 0, failed = 0, gone = 0;
  const started = Date.now();
  for (const row of data ?? []) {
    if (Date.now() - started > 50_000) break;
    try {
      await syncSubscription(stripe, row.stripe_subscription_id as string, row.user_id as string);
      checked++;
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === "resource_missing") {
        // Stripe no longer has it (deleted test data, etc.): it can't unlock anything.
        await db.from("subscriptions").update({ status: "canceled", updated_at: new Date().toISOString() }).eq("user_id", row.user_id as string);
        gone++;
      } else {
        failed++;
        await logEvent("billing_cron_sync_failed", { userId: row.user_id, message: e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200) });
      }
    }
  }
  if (failed || gone) await logEvent("billing_cron_summary", { checked, failed, gone });
  return NextResponse.json({ checked, failed, gone });
}
