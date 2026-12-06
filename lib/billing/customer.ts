import type Stripe from "stripe";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PaidPlan } from "./plans";

/** One Stripe customer per host, tagged with their Supabase user id. Creates it (and the billing row) on first use. */
export async function ensureCustomer(
  stripe: Stripe,
  supabase: SupabaseClient,
  user: User,
  existing: string | null | undefined,
  plan: PaidPlan,
): Promise<string> {
  if (existing) return existing;
  const { data: profile } = await supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle();
  const found = await stripe.customers.search({ query: `metadata['user_id']:'${user.id}'`, limit: 1 }).catch(() => null);
  const customerId =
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
    await admin.from("subscriptions").upsert({ user_id: user.id, stripe_customer_id: customerId, plan, status: "incomplete" }, { onConflict: "user_id" });
  }
  return customerId;
}
