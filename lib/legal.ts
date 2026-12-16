/**
 * Seller details shown on /terms.
 * legalName is the individual who receives payments (not a company).
 * state is the US state whose law governs the terms.
 * supportEmail is the monitored inbox for billing and refund requests.
 * Anything still wrapped in [[ ]] is a placeholder, not a real value, and the live-mode checklist has a step that
 * blocks switching Stripe to live until none are left.
 */
export const SELLER = {
  legalName: "Morgen O'Connor",
  state: "Pennsylvania",
  supportEmail: "333morgen@gmail.com",
} as const;

/** True once every placeholder has been replaced. */
export const SELLER_DETAILS_COMPLETE = Object.values(SELLER).every((v) => !v.includes("[["));
