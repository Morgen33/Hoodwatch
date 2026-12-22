import type Stripe from "stripe";

export type CodeProblem = "used" | "unknown" | "expired" | "inactive" | "slow" | "notyours" | "empty";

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
  empty: "Type a promo code first.",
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

/**
 * A free code: 100% off, either forever (e.g. TAPPEDIN_FREE) or for a set number of months (e.g. TAPPEDIN_FREE_1Y, 12 months).
 * Nothing is due while it lasts, so no card and no trial. When a time-limited one runs out, the plan needs a card or it ends.
 */
export function isFreeCoupon(coupon: Stripe.Coupon) {
  return (coupon.percent_off ?? 0) >= 100 && (coupon.duration === "forever" || coupon.duration === "repeating");
}

/** Same as isFreeCoupon, plus the code can still be redeemed. Used before applying a code. */
export function isRedeemableFreeCoupon(coupon: Stripe.Coupon) {
  return coupon.valid && isFreeCoupon(coupon);
}
