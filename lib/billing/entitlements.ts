import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getUser } from "@/lib/supabase/server";
import { planAllows, type Feature, type Plan } from "./plans";
import { paywallState, subscriptionIsLive } from "./access";
import { logEvent } from "@/lib/log";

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
  /** An admin switched this account off: no paid plan, no ingest. */
  disabled: boolean;
  /** False until billing is fully set up (keys + webhook secret + service key). While false, everyone gets everything. */
  enforced: boolean;
};

let warnedConfig = false;
/** Gating switches on once every billing secret is in place. Half-configured production fails CLOSED (everyone Free) and logs loudly. */
export function paywallEnforced() {
  const s = paywallState(process.env);
  if (s.missing.length && !warnedConfig) {
    warnedConfig = true;
    void logEvent("billing_config_incomplete", { missing: s.missing, closed: s.closedByDefault });
  }
  return s.enforced;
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
    disabled: false,
    enforced: paywallEnforced(),
  };
  if (!userId) return base;

  const [{ data: sub, error }, { data: profile }, { data: acc }] = await Promise.all([
    db
      .from("subscriptions")
      .select("plan, status, trial_end, current_period_end, cancel_at_period_end, founding, free_code, comped, stripe_customer_id, stripe_subscription_id, past_due_since, updated_at")
      .eq("user_id", userId)
      .maybeSingle(),
    db.from("profiles").select("x_handle, disabled").eq("id", userId).maybeSingle(),
    // Missing table (migration not run yet) just comes back as an error and is ignored.
    db.from("her_era_access").select("access_plan, held").eq("user_id", userId).maybeSingle(),
  ]);

  // Billing table not installed yet (migration not run, Postgres 42P01): don't gate anything. Any other error keeps the gate on.
  if (error) {
    if (error.code === "42P01") base.enforced = false;
    else void logEvent("entitlement_read_failed", { code: error.code, message: error.message.slice(0, 200) });
  }

  const disabled = !!profile?.disabled;
  const rawLive = !!sub && ["trialing", "active", "past_due"].includes(sub.status);
  const live = !disabled && !!sub && subscriptionIsLive(sub);
  const comped =
    !disabled && (!!sub?.comped || (!!profile?.x_handle && compHandles().includes(String(profile.x_handle).toLowerCase())));
  // One paid plan. A live subscription of any kind (old Host or Pro, a trial, a promo code) or a comp is the whole plan.
  const paidPlan: Plan = comped || live ? "pro" : "free";
  // Holding at least one HER ERA is the whole plan too. Older rows may still say "host"; they count the same.
  const holderAccess =
    !disabled && (acc?.access_plan === "host" || acc?.access_plan === "pro")
      ? { plan: "pro" as const, held: Number(acc?.held ?? 0) }
      : null;
  const billedPlan: Plan = paidPlan !== "free" || holderAccess ? "pro" : "free";

  return {
    ...base,
    plan: disabled ? "free" : base.enforced ? billedPlan : "pro",
    billedPlan,
    status: disabled ? "disabled" : comped ? "comped" : rawLive && !live ? "expired" : sub?.status ?? null,
    disabled,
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
