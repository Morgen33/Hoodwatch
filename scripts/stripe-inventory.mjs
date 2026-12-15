#!/usr/bin/env node
// Read-only inventory of a Stripe account's coupons, promotion codes, prices and live subscriptions. No secrets in the output.
//   STRIPE_SECRET_KEY_OLD=sk_test_... node scripts/stripe-inventory.mjs [--out path]
// TEST keys only. Writes /workspace/tappedin-cws/old-stripe-inventory.json by default (the setup script reads that file).
import fs from "node:fs";
import Stripe from "stripe";
const args = process.argv.slice(2);
const out = args.includes("--out") ? args[args.indexOf("--out") + 1] : "/workspace/tappedin-cws/old-stripe-inventory.json";
const key = process.env.STRIPE_SECRET_KEY_OLD;
if (!key || !/^(sk|rk)_test_/.test(key)) { console.error("Set STRIPE_SECRET_KEY_OLD to a TEST-mode key."); process.exit(1); }
const stripe = new Stripe(key, { appInfo: { name: "Tapped In inventory" } });
const all = async (list) => { const r = []; for await (const x of list) r.push(x); return r; };
const acct = await stripe.accounts.retrieve();
const coupons = (await all(stripe.coupons.list({ limit: 100 }))).map((c) => ({ id: c.id, name: c.name, percent_off: c.percent_off, amount_off: c.amount_off, currency: c.currency, duration: c.duration, duration_in_months: c.duration_in_months, max_redemptions: c.max_redemptions, times_redeemed: c.times_redeemed, redeem_by: c.redeem_by, valid: c.valid, metadata: c.metadata }));
const promotion_codes = (await all(stripe.promotionCodes.list({ limit: 100 }))).map((p) => ({ code: p.code, coupon: typeof p.promotion?.coupon === "string" ? p.promotion.coupon : p.promotion?.coupon?.id, active: p.active, max_redemptions: p.max_redemptions, times_redeemed: p.times_redeemed, expires_at: p.expires_at, restrictions: p.restrictions, metadata: p.metadata }));
const prices = (await all(stripe.prices.list({ limit: 100 }))).map((p) => ({ id: p.id, product: p.product, active: p.active, unit_amount: p.unit_amount, currency: p.currency, interval: p.recurring?.interval, lookup_key: p.lookup_key }));
const products = (await all(stripe.products.list({ limit: 100 }))).map((p) => ({ id: p.id, name: p.name, active: p.active }));
const subscriptions = [];
for (const status of ["active", "trialing", "past_due"]) for (const s of await all(stripe.subscriptions.list({ status, limit: 100 }))) {
  subscriptions.push({ id: s.id, status: s.status, customer: typeof s.customer === "string" ? s.customer : s.customer.id, user_id: s.metadata?.user_id ?? null, code: s.metadata?.code ?? null, trial_end: s.trial_end, current_period_end: s.items.data[0]?.current_period_end ?? null, cancel_at_period_end: s.cancel_at_period_end, coupon: s.discounts?.map((d) => (typeof d === "string" ? d : d.source?.coupon)).filter(Boolean) ?? [] });
}
const webhook_endpoints = (await all(stripe.webhookEndpoints.list({ limit: 100 }))).map((w) => ({ id: w.id, url: w.url, status: w.status, enabled_events: w.enabled_events }));
fs.writeFileSync(out, JSON.stringify({ account: acct.id, taken_at: new Date().toISOString(), coupons, promotion_codes, products, prices, subscriptions, webhook_endpoints }, null, 2));
console.log("Wrote", out, "-", coupons.length, "coupons,", promotion_codes.length, "promotion codes,", subscriptions.length, "live subscriptions.");
