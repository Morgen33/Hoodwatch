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

/**
 * The one paid plan's price is found by lookup key, which exists in both test and live mode,
 * so switching to live only means swapping the API keys (and creating the same lookup key in live).
 */
export const PRICE_LOOKUP_KEY = "tappedin_monthly";

/** Kept so subscription sync can still recognize a historical founding coupon if one is present. Not offered at checkout. */
export const FOUNDING_COUPON = process.env.STRIPE_FOUNDING_COUPON || "TAPPEDIN_FOUNDING_5";

let priceCache: string | null = null;

/** The $/month price for new subscriptions. STRIPE_PRICE overrides the lookup if it's ever set. */
export async function priceId(stripe: Stripe): Promise<string> {
  if (process.env.STRIPE_PRICE) return process.env.STRIPE_PRICE;
  if (priceCache) return priceCache;
  const { data } = await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], active: true, limit: 1 });
  if (!data[0]) throw new Error(`No active Stripe price with lookup key ${PRICE_LOOKUP_KEY}`);
  priceCache = data[0].id;
  return priceCache;
}

/**
 * Which plan a Stripe price stands for. There is one paid plan now, so every Tapped In price is the whole plan ("pro").
 * Old Host prices still map to "host" for the record; entitlements treat any paid plan the same.
 */
export function planFromPrice(price: Stripe.Price | null | undefined): PaidPlan | null {
  if (!price) return null;
  const meta = price.metadata?.plan;
  if (meta === "host" || meta === "pro") return meta;
  if (price.lookup_key === "tappedin_host_monthly") return "host";
  if (price.lookup_key === PRICE_LOOKUP_KEY || price.lookup_key === "tappedin_pro_monthly") return "pro";
  if (price.id === process.env.STRIPE_PRICE) return "pro";
  return null;
}
