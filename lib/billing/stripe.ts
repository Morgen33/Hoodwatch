import Stripe from "stripe";
import { type PaidPlan } from "./plans";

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

/** Kept so subscription sync can still recognize a historical founding coupon if one is present. Not offered at checkout. */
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
