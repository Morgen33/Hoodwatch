import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import { FOUNDING_LIMIT, type PaidPlan } from "./plans";

let client: Stripe | null | undefined;

/** One Stripe client per server instance, or null when STRIPE_SECRET_KEY isn't set yet. */
export function getStripe(): Stripe | null {
  if (client !== undefined) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  client = key ? new Stripe(key, { appInfo: { name: "Tapped In" } }) : null;
  return client;
}

/** Lookup keys exist in both test and live mode, so switching to live only means swapping the API keys. */
export const LOOKUP_KEY: Record<PaidPlan, string> = {
  host: "tappedin_host_monthly",
  pro: "tappedin_pro_monthly",
};

export const FOUNDING_COUPON = process.env.STRIPE_FOUNDING_COUPON || "TAPPEDIN_FOUNDING_5";

const priceCache = new Map<PaidPlan, string>();

export async function priceIdFor(stripe: Stripe, plan: PaidPlan): Promise<string> {
  const fromEnv = plan === "host" ? process.env.STRIPE_PRICE_HOST : process.env.STRIPE_PRICE_PRO;
  if (fromEnv) return fromEnv;
  const hit = priceCache.get(plan);
  if (hit) return hit;
  const { data } = await stripe.prices.list({ lookup_keys: [LOOKUP_KEY[plan]], active: true, limit: 1 });
  if (!data[0]) throw new Error(`No active Stripe price with lookup key ${LOOKUP_KEY[plan]}`);
  priceCache.set(plan, data[0].id);
  return data[0].id;
}

/** Works out host/pro from a Stripe price: its metadata first, then its lookup key. */
export function planFromPrice(price: Stripe.Price | null | undefined): PaidPlan | null {
  if (!price) return null;
  const meta = price.metadata?.plan;
  if (meta === "host" || meta === "pro") return meta;
  if (price.lookup_key === LOOKUP_KEY.pro) return "pro";
  if (price.lookup_key === LOOKUP_KEY.host) return "host";
  if (price.id === process.env.STRIPE_PRICE_PRO) return "pro";
  if (price.id === process.env.STRIPE_PRICE_HOST) return "host";
  return null;
}

let foundingMemo: { at: number; left: number } | null = null;

/**
 * Founding spots left out of 25. Stripe's coupon is the hard cap (max_redemptions = 25), so it's the source of truth.
 * Falls back to counting founding rows in Supabase, then to null (unknown) if neither is available.
 */
export async function foundingSpotsLeft(): Promise<number | null> {
  if (foundingMemo && Date.now() - foundingMemo.at < 20_000) return foundingMemo.left;
  let left: number | null = null;
  const stripe = getStripe();
  if (stripe) {
    try {
      const c = await stripe.coupons.retrieve(FOUNDING_COUPON);
      const cap = c.max_redemptions ?? FOUNDING_LIMIT;
      left = c.valid ? Math.max(0, cap - c.times_redeemed) : 0;
    } catch {
      left = null;
    }
  }
  if (left == null) {
    try {
      const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
      const { data, error } = await sb.rpc("tappedin_founding_taken");
      if (!error && typeof data === "number") left = Math.max(0, FOUNDING_LIMIT - data);
    } catch {
      left = null;
    }
  }
  if (left != null) foundingMemo = { at: Date.now(), left };
  return left;
}
