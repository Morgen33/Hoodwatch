/**
 * Seller details shown on /terms. FILL THESE IN BEFORE TAKING LIVE PAYMENTS.
 * Anything still wrapped in [[ ]] is a placeholder, not a real value, and the live-mode checklist has a step that
 * blocks switching Stripe to live until none are left. Do not guess: use your real legal name, state and a monitored inbox.
 */
export const SELLER = {
  legalName: "[[SELLER LEGAL NAME: person or company that receives the payments]]",
  state: "[[STATE: US state whose law governs these terms]]",
  supportEmail: "[[SUPPORT EMAIL: monitored address for billing and refund requests]]",
} as const;

/** True once every placeholder has been replaced. */
export const SELLER_DETAILS_COMPLETE = Object.values(SELLER).every((v) => !v.includes("[["));
