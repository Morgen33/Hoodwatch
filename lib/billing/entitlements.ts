import { cache } from "react";
import { getUser } from "@/lib/supabase/server";
import { LIVE_STATUSES, planAllows, type Feature, type Plan } from "./plans";

const RANK: Record<Plan, number> = { free: 0, host: 1, pro: 2 };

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
  comped: boolean;
  customerId: string | null;
  /** Whole days left in a free trial, or null when not trialing. */
  trialDaysLeft: number | null;
  /** Free access unlocked by minting HER ERA, while it lasts. */
  mintAccess: { plan: Exclude<Plan, "free">; until: string } | null;
  /** Holds a HER ERA (gets the holder price on Host). */
  holder: boolean;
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

/** What the signed-in host can use. Cached per request. */
export const getEntitlement = cache(async (): Promise<Entitlement> => {
  const { supabase, user } = await getUser();
  const base: Entitlement = {
    plan: "free",
    billedPlan: "free",
    status: null,
    trialEnd: null,
    periodEnd: null,
    cancelAtPeriodEnd: false,
    founding: false,
    comped: false,
    customerId: null,
    trialDaysLeft: null,
    mintAccess: null,
    holder: false,
    enforced: paywallEnforced(),
  };
  if (!user) return base;

  const [{ data: sub, error }, { data: profile }, { data: acc }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("plan, status, trial_end, current_period_end, cancel_at_period_end, founding, comped, stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("profiles").select("x_handle").eq("id", user.id).maybeSingle(),
    // Missing table (migration not run yet) just comes back as an error and is ignored.
    supabase.from("her_era_access").select("access_plan, access_until, holder").eq("user_id", user.id).maybeSingle(),
  ]);

  // Billing table not installed yet (migration not run): don't gate anything.
  if (error) base.enforced = false;

  const comped = !!sub?.comped || (!!profile?.x_handle && compHandles().includes(String(profile.x_handle).toLowerCase()));
  const live = !!sub && LIVE_STATUSES.includes(sub.status);
  const paid: Plan = comped ? "pro" : live ? (sub!.plan as Plan) : "free";
  const mintAccess =
    acc?.access_until && acc.access_plan && +new Date(acc.access_until) > Date.now()
      ? { plan: acc.access_plan as Exclude<Plan, "free">, until: acc.access_until as string }
      : null;
  const billedPlan: Plan = mintAccess && RANK[mintAccess.plan] > RANK[paid] ? mintAccess.plan : paid;

  return {
    ...base,
    plan: base.enforced ? billedPlan : "pro",
    billedPlan,
    status: comped ? "comped" : sub?.status ?? null,
    trialEnd: sub?.trial_end ?? null,
    periodEnd: sub?.current_period_end ?? null,
    cancelAtPeriodEnd: !!sub?.cancel_at_period_end,
    founding: !!sub?.founding,
    comped,
    customerId: sub?.stripe_customer_id ?? null,
    mintAccess,
    holder: !!acc?.holder,
    trialDaysLeft:
      !mintAccess && sub?.status === "trialing" && sub.trial_end ? Math.max(0, Math.ceil((+new Date(sub.trial_end) - Date.now()) / 86_400_000)) : null,
  };
});

export async function can(feature: Feature) {
  const e = await getEntitlement();
  return planAllows(e.plan, feature);
}
