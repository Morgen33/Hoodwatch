import type Stripe from "stripe";
import type { PaidPlan } from "./plans";
import { LOOKUP_KEY } from "./stripe";

export type CodeProblem = "used" | "unknown" | "expired" | "inactive" | "slow" | "notyours";

export type CodeCheck =
  | { ok: true; promo: Stripe.PromotionCode; coupon: Stripe.Coupon }
  | { ok: false; problem: CodeProblem };

/** What each problem says to the host. Plain and specific, so they know whether to retry or ask for a new code. */
export const CODE_MESSAGES: Record<CodeProblem, string> = {
  used: "That code has already been used. Each code works once, so ask whoever gave it to you for a new one.",
  unknown: "We don't recognize that code. Check the spelling and try again.",
  expired: "That code has expired.",
  inactive: "That code isn't active anymore.",
  slow: "Too many code tries for now. Wait an hour and try again, or ask whoever gave you the code to check it.",
  notyours: "That code was made for a different X account. Sign in with the account it was made for.",
};

const now = () => Date.now() / 1000;

/**
 * Looks a code up the way a person types it, and says exactly why it won't work if it won't.
 * Inactive codes are fetched too (Stripe switches a code off once it hits its limit), so "used" and "expired" can be told apart from "never existed".
 */
export async function checkCode(stripe: Stripe, typed: string): Promise<CodeCheck> {
  const code = typed.trim();
  if (!code || code.length > 64 || !/^[A-Za-z0-9_-]+$/.test(code)) return { ok: false, problem: "unknown" };

  const look = async (c: string) =>
    (await stripe.promotionCodes.list({ code: c, limit: 10, expand: ["data.promotion.coupon"] })).data;
  let found = await look(code);
  if (!found.length && code !== code.toUpperCase()) found = await look(code.toUpperCase());
  if (!found.length) return { ok: false, problem: "unknown" };

  // Prefer a code that still works if several share the text (an old one switched off and a new one made).
  const promo = found.find((p) => p.active) ?? found[0];
  const raw = promo.promotion?.coupon;
  const coupon = !raw ? null : typeof raw === "string" ? await stripe.coupons.retrieve(raw) : raw;
  if (!coupon) return { ok: false, problem: "unknown" };

  const promoUsedUp = promo.max_redemptions != null && promo.times_redeemed >= promo.max_redemptions;
  const couponUsedUp = coupon.max_redemptions != null && coupon.times_redeemed >= coupon.max_redemptions;
  if (promoUsedUp || couponUsedUp) return { ok: false, problem: "used" };
  if ((promo.expires_at && promo.expires_at < now()) || (coupon.redeem_by && coupon.redeem_by < now())) return { ok: false, problem: "expired" };
  if (!coupon.valid) return { ok: false, problem: "expired" };
  if (!promo.active) return { ok: false, problem: "inactive" };
  return { ok: true, promo, coupon };
}

/** 100% off, forever: nothing is ever due, so no card and no trial. */
export function isFreeForever(coupon: Stripe.Coupon) {
  return coupon.valid && coupon.duration === "forever" && (coupon.percent_off ?? 0) >= 100;
}

/**
 * The plan a code unlocks. A `plan` tag on the code (or its coupon) wins. Otherwise, a coupon limited to the Host product
 * gives Host, and anything that covers Pro gives Pro, so nobody has to pick.
 */
export async function planForCode(stripe: Stripe, promo: Stripe.PromotionCode, coupon: Stripe.Coupon): Promise<PaidPlan> {
  const tag = promo.metadata?.plan || coupon.metadata?.plan;
  if (tag === "host" || tag === "pro") return tag;
  const products = coupon.applies_to?.products;
  if (!products?.length) return "pro";
  const { data } = await stripe.prices.list({ lookup_keys: [LOOKUP_KEY.host, LOOKUP_KEY.pro], active: true, limit: 2 });
  const productOf = (key: string) => {
    const p = data.find((x) => x.lookup_key === key)?.product;
    return typeof p === "string" ? p : p?.id;
  };
  const proProduct = productOf(LOOKUP_KEY.pro);
  if (proProduct && products.includes(proProduct)) return "pro";
  const hostProduct = productOf(LOOKUP_KEY.host);
  if (hostProduct && products.includes(hostProduct)) return "host";
  return "pro";
}
