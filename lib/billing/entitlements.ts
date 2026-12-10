import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getUser } from "@/lib/supabase/server";
import { LIVE_STATUSES, planAllows, type Feature, type Plan } from "./plans";

export type Entitlement = {
  /** The plan whose features this host gets right now. */
  plan: Plan;
  /** The plan they're paying for (or trialing), even if gating is off. */
  billedPlan: Plan;
  status: string | null;
  trialEnd: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  founding: boolean;
  /** On a 100%-off promo code (forever, or for a set time like a year): subscribed, nothing due while it lasts. */
  freeCode: boolean;
  comped: boolean;
  customerId: string | null;
  subscriptionId: string | null;
  /** Whole days left in a free trial, or null when not trialing. */
  trialDaysLeft: number | null;
  /** The plan they're paying for (or trialing), before HER ERA is applied. */
  paidPlan: Plan;
  /** The full plan, free, from holding HER ERA, for as long as they hold one. */
  holderAccess: { plan: Exclude<Plan, "free">; held: number } | null;
  /** False until billing is fully set up (keys + webhook secret + service key). While false, everyone gets everything. */
  enforced: boolean;
};

/** Gating only switches on once every billing secret is in place, so a half-set-up deploy never locks anyone out. */
export function paywallEnforced() {
  if (process.env.TAPPEDIN_PAYWALL === "off") return false;
  return !!(
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)
  );
}

function compHandles() {
  return (process.env.TAPPEDIN_COMP_HANDLES ?? "")
    .split(",")
    .map((h) => h.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
}

/**
 * What one host can use right now. `db` is either the signed-in host's own client (RLS limits it to their rows)
 * or the service-role client, which is how the extension's plan check looks a host up by their key.
 */
export async function loadEntitlement(db: SupabaseClient, userId: string | null): Promise<Entitlement> {
  const base: Entitlement = {
    plan: "free",
    billedPlan: "free",
    status: null,
    trialEnd: null,
    periodEnd: null,
    cancelAtPeriodEnd: false,
    founding: false,
    freeCode: false,
    comped: false,
    customerId: null,
    subscriptionId: null,
    trialDaysLeft: null,
    paidPlan: "free",
    holderAccess: null,
    enforced: paywallEnforced(),
  };
  if (!userId) return base;

  const [{ data: sub, error }, { data: profile }, { data: acc }] = await Promise.all([
    db
      .from("subscriptions")
      .select("plan, status, trial_end, current_period_end, cancel_at_period_end, founding, free_code, comped, stripe_customer_id, stripe_subscription_id")
      .eq("user_id", userId)
      .maybeSingle(),
    db.from("profiles").select("x_handle").eq("id", userId).maybeSingle(),
    // Missing table (migration not run yet) just comes back as an error and is ignored.
    db.from("her_era_access").select("access_plan, held").eq("user_id", userId).maybeSingle(),
  ]);

  // Billing table not installed yet (migration not run): don't gate anything.
  if (error) base.enforced = false;

  const comped = !!sub?.comped || (!!profile?.x_handle && compHandles().includes(String(profile.x_handle).toLowerCase()));
  const live = !!sub && LIVE_STATUSES.includes(sub.status);
  // One paid plan. A live subscription of any kind (old Host or Pro, a trial, a promo code) or a comp is the whole plan.
  const paidPlan: Plan = comped || live ? "pro" : "free";
  // Holding at least one HER ERA is the whole plan too. Older rows may still say "host"; they count the same.
  const holderAccess =
    acc?.access_plan === "host" || acc?.access_plan === "pro"
      ? { plan: "pro" as const, held: Number(acc?.held ?? 0) }
      : null;
  const billedPlan: Plan = paidPlan !== "free" || holderAccess ? "pro" : "free";

  return {
    ...base,
    plan: base.enforced ? billedPlan : "pro",
    billedPlan,
    status: comped ? "comped" : sub?.status ?? null,
    trialEnd: sub?.trial_end ?? null,
    periodEnd: sub?.current_period_end ?? null,
    cancelAtPeriodEnd: !!sub?.cancel_at_period_end,
    founding: !!sub?.founding,
    freeCode: !!sub?.free_code,
    comped,
    customerId: sub?.stripe_customer_id ?? null,
    subscriptionId: sub?.stripe_subscription_id ?? null,
    paidPlan,
    holderAccess,
    trialDaysLeft:
      !holderAccess && sub?.status === "trialing" && sub.trial_end ? Math.max(0, Math.ceil((+new Date(sub.trial_end) - Date.now()) / 86_400_000)) : null,
  };
}

/** What the signed-in host can use. Cached per request. */
export const getEntitlement = cache(async (): Promise<Entitlement> => {
  const { supabase, user } = await getUser();
  return loadEntitlement(supabase, user?.id ?? null);
});

export async function can(feature: Feature) {
  const e = await getEntitlement();
  return planAllows(e.plan, feature);
}
