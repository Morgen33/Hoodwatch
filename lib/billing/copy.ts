// Wording for billing return banners and the checkout confirm page.
// Kept here so the sentences stay testable and the checkout route itself doesn't grow a second copy.

/** After a Checkout that charged the first month (checkout=paid, and the subscription is not a free code). */
export const PAID_CHECKOUT_NOTE = "You're subscribed. Your first month is paid, and everything stays unlocked.";

/** After a Checkout whose subscription is covered by a free promo code. Nothing was charged. */
export const FREE_CODE_CHECKOUT_NOTE = "You're in. Your promo code covered it, and nothing was charged.";

const NOTES: Record<string, string> = {
  success: "You're in. Everything is unlocked, and nothing has been charged.",
  free: "You're in. Your promo code covers it, so there's nothing to pay.",
  code: "You're in. Your promo code covers it, so there's nothing to pay.",
  canceled: "No problem, nothing was charged. Your plan didn't change.",
  already: "You already have the plan. Use Manage billing to add a card or cancel.",
  not_configured: "Payments aren't switched on yet. Check back soon.",
  error: "Stripe didn't take that. Nothing was charged. Try again in a minute.",
};

const PAY_NOW_FAILED = "Stripe didn't finish saving that card. Nothing was charged. Try \"Pay now\" again in a minute.";
const CARD_ADDED = "Card added. Your plan carries on when the trial or code ends.";
const PORTAL_NONE = "You don't have a subscription to manage yet.";
const PORTAL_ERROR = "Couldn't open the billing portal. Try again in a minute.";

/** The status line on Plan & billing. A free code on the paid-return path must not say the month was paid. */
export function billingStatusNote(opts: {
  payNowFailed: boolean;
  checkout: string | null;
  coveredByFreeCode: boolean;
  card: string | null;
  portal: string | null;
}): string | null {
  if (opts.payNowFailed) return PAY_NOW_FAILED;
  if (opts.checkout === "paid") return opts.coveredByFreeCode ? FREE_CODE_CHECKOUT_NOTE : PAID_CHECKOUT_NOTE;
  if (opts.card === "added") return CARD_ADDED;
  if (opts.checkout) return NOTES[opts.checkout] ?? null;
  if (opts.portal === "none") return PORTAL_NONE;
  if (opts.portal === "error") return PORTAL_ERROR;
  return null;
}

/**
 * A finished subscription Checkout where a discount brought the amount due to $0.
 * Setup-mode "Subscribe now" (saving a card to end a trial) is not this: that session has no total.
 */
export function checkoutCoveredByCode(session: {
  mode: string | null;
  amount_total: number | null;
  total_details: { amount_discount: number } | null;
}): boolean {
  return session.mode === "subscription" && session.amount_total === 0 && (session.total_details?.amount_discount ?? 0) > 0;
}

/** Signed-out and no-promo confirms keep these sentences. A ?promo= link must not promise the 14-day trial. */
export const TRIAL_CONFIRM = "Start your 14-day free trial. No card needed.";
export const SUBSCRIBE_NOW_CONFIRM = "Subscribe now: $10/month, billed through Stripe.";
export const PROMO_CONFIRM = "Your promo code is filled in. Continue to apply it. If the code covers the plan, nothing is charged.";

export function confirmPageParagraph(mode: string, promo: string): string {
  if (mode === "now") return promo ? `${SUBSCRIBE_NOW_CONFIRM} Your promo code is filled in.` : SUBSCRIBE_NOW_CONFIRM;
  if (promo) return PROMO_CONFIRM;
  return TRIAL_CONFIRM;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The one-button confirm page. It only describes the next step; the button POSTs, and this HTML changes nothing. */
export function confirmPageHtml(opts: { promo: string; mode: string }): string {
  const label = opts.mode === "now" ? "Continue to checkout" : "Continue";
  const paragraph = confirmPageParagraph(opts.mode, opts.promo);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tapped In: continue</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#160509;color:#f8f2ef;font:16px system-ui,sans-serif}main{max-width:26rem;padding:2rem;text-align:center}button{background:#f2a39a;color:#160509;border:0;border-radius:999px;padding:.8rem 1.6rem;font-weight:700;font-size:1rem;cursor:pointer}p{color:#c3a9a6}</style></head>
<body><main><h1>Tapped In</h1><p>${paragraph}</p>
<form method="post" action="/api/billing/checkout"><input type="hidden" name="promo" value="${esc(opts.promo)}"><input type="hidden" name="mode" value="${esc(opts.mode)}"><button type="submit">${label}</button></form>
<p><a style="color:#f2a39a" href="/dashboard/billing">Back to Plan &amp; billing</a></p></main></body></html>`;
}
