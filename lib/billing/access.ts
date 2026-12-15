// Pure rules for "does this subscription row still unlock the plan right now". No imports, so it is unit-tested directly.

/** Stripe statuses that can still get the paid features (inside the windows below). */
export const LIVE_STATUSES = ["trialing", "active", "past_due"];
/** Renewal webhooks can lag a little; an active row stays good this long after its period end. */
export const ACTIVE_SLACK_MS = 24 * 3600_000;
/** A failed renewal keeps access for this long, counted from when the row first went past_due. */
export const PAST_DUE_GRACE_MS = 3 * 24 * 3600_000;

export type SubRow = {
  status: string | null;
  trial_end?: string | null;
  current_period_end?: string | null;
  past_due_since?: string | null;
  updated_at?: string | null;
  comped?: boolean | null;
};

const t = (s: string | null | undefined) => (s ? +new Date(s) : NaN);

/** True while this row should unlock the paid plan. Comped rows always do; everything else has to be inside its window. */
export function subscriptionIsLive(sub: SubRow | null | undefined, now = Date.now()): boolean {
  if (!sub) return false;
  if (sub.comped) return true;
  const status = sub.status ?? "";
  if (status === "trialing") {
    const end = t(sub.trial_end);
    return Number.isNaN(end) || end > now;
  }
  if (status === "active") {
    const end = t(sub.current_period_end);
    return Number.isNaN(end) || end + ACTIVE_SLACK_MS > now;
  }
  if (status === "past_due") {
    const since = t(sub.past_due_since ?? sub.updated_at);
    return Number.isNaN(since) || since + PAST_DUE_GRACE_MS > now;
  }
  return false;
}

/** Names of the billing settings that are not set. */
export function billingConfigMissing(env: Record<string, string | undefined>): string[] {
  const missing: string[] = [];
  if (!env.STRIPE_SECRET_KEY) missing.push("STRIPE_SECRET_KEY");
  if (!env.STRIPE_WEBHOOK_SECRET) missing.push("STRIPE_WEBHOOK_SECRET");
  if (!env.SUPABASE_SERVICE_ROLE_KEY && !env.SUPABASE_SECRET_KEY) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  return missing;
}

/**
 * Whether paid features are gated. Fully configured: yes. Explicitly switched off (TAPPEDIN_PAYWALL=off): no.
 * Half-configured: open on a laptop or preview (so local work isn't blocked), but CLOSED on production or with a live Stripe key,
 * so a missing secret can never hand out the plan for free.
 */
export function paywallState(env: Record<string, string | undefined>): { enforced: boolean; missing: string[]; closedByDefault: boolean } {
  if (env.TAPPEDIN_PAYWALL === "off") return { enforced: false, missing: [], closedByDefault: false };
  const missing = billingConfigMissing(env);
  if (!missing.length) return { enforced: true, missing, closedByDefault: false };
  const strict = env.VERCEL_ENV === "production" || /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? "");
  return { enforced: strict, missing, closedByDefault: strict };
}

/** Handles allowed to use the admin page (lowercase, no @). */
export function adminHandles(env: Record<string, string | undefined>): string[] {
  return (env.TAPPEDIN_ADMIN_HANDLES || "aiarsenals,web3womensday")
    .split(",")
    .map((h) => h.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);
}
export const isAdminHandle = (handle: string | null | undefined, env: Record<string, string | undefined>) =>
  !!handle && adminHandles(env).includes(handle.replace(/^@/, "").toLowerCase());
