#!/usr/bin/env node
// Sets up a fresh Stripe TEST account for Tapped In. Safe to re-run: it looks things up before creating them.
//
//   STRIPE_SECRET_KEY_TAPPEDIN_NEW=sk_test_... node scripts/stripe-setup-new-account.mjs [--inventory path] [--dry-run]
//
// What it creates: product "Tapped In" + $10/month price (lookup key tappedin_monthly), the free coupons
// (TAPPEDIN_FREE_1Y = 100% off for 12 months, TAPPEDIN_FREE = 100% off forever), every coupon and per-person promotion
// code listed in the inventory file if there is one (same codes, same metadata such as the x_handle lock), plus the built-in TAPPEDINSTAKE code (forever-free, one use), a customer-portal
// configuration (metadata.app = "tappedin"), and the webhook endpoint at https://tappedin.fun/api/stripe/webhook.
//
// Secrets: the key is read from the environment and never printed. The webhook signing secret only exists at creation
// time, so it is written to a private (0600) file whose path you pass as --secrets-out (default: a temp file); use it to
// set STRIPE_WEBHOOK_SECRET and then delete it. Nothing secret goes to stdout or to the result file.
// TEST MODE ONLY: it refuses any key that is not sk_test_ / rk_test_.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Stripe from "stripe";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const dry = args.includes("--dry-run");
const invPath = flag("--inventory") || "/workspace/tappedin-cws/old-stripe-inventory.json";
const resultPath = flag("--result") || "/workspace/tappedin-cws/new-stripe-setup-result.json";
const secretsOut = flag("--secrets-out") || path.join(os.tmpdir(), "tappedin-new-stripe-secrets.json");
const WEBHOOK_URL = "https://tappedin.fun/api/stripe/webhook";
// Exactly the events app/api/stripe/webhook/route.ts handles.
const EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.trial_will_end",
  "invoice.paid",
  "invoice.payment_failed",
];
// Codes that always get created. Each person gets their own single-use code (never a shared public one). Stake's code is
// forever-free and works once; his X handle isn't known, so it has no handle lock.
const BUILTIN_CODES = [
  { code: "TAPPEDINSTAKE", coupon: "TAPPEDIN_FREE", active: true, max_redemptions: 1, metadata: { for: "Stake" } },
];
const PRICE_LOOKUP_KEY = "tappedin_monthly";
const PRICE_CENTS = 1000;

const key = process.env.STRIPE_SECRET_KEY_TAPPEDIN_NEW;
if (!key) { console.error("Set STRIPE_SECRET_KEY_TAPPEDIN_NEW first."); process.exit(1); }
if (!/^(sk|rk)_test_/.test(key)) { console.error("Refusing: that is not a TEST-mode key. This script never runs against live mode."); process.exit(1); }
const stripe = new Stripe(key, { appInfo: { name: "Tapped In setup" } });

const log = (...a) => console.log(...a);
const result = { created: [], existing: [], notes: [] };
const did = (kind, what) => { result.created.push(kind + ": " + what); log("  created", kind, what); };
const had = (kind, what) => { result.existing.push(kind + ": " + what); log("  already there", kind, what); };

let inv = { coupons: [], promotion_codes: [] };
if (fs.existsSync(invPath)) inv = JSON.parse(fs.readFileSync(invPath, "utf8"));
else log("No inventory file at " + invPath + ": creating the standard coupons and the built-in codes only.");

const acct = await stripe.accounts.retrieve();
log("Account:", acct.id, "(" + (acct.settings?.dashboard?.display_name || acct.business_profile?.name || "unnamed") + ")");
result.account = acct.id;
if (dry) log("DRY RUN: nothing will be created.");

// ---------- product + price ----------
let product = null;
for await (const p of stripe.products.list({ active: true, limit: 100 })) if (p.name === "Tapped In") { product = p; break; }
if (product) had("product", product.id);
else if (!dry) { product = await stripe.products.create({ name: "Tapped In", description: "Tapped In plan: every feature, billed monthly.", metadata: { app: "tappedin" } }); did("product", product.id); }

let price = (await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], active: true, limit: 1 })).data[0];
if (price) {
  had("price", price.id + " (" + price.unit_amount + " " + price.currency + ")");
  if (price.unit_amount !== PRICE_CENTS) result.notes.push("WARNING: existing price " + price.id + " is " + price.unit_amount + " cents, not " + PRICE_CENTS);
} else if (!dry) {
  price = await stripe.prices.create({ product: product.id, currency: "usd", unit_amount: PRICE_CENTS, recurring: { interval: "month" }, lookup_key: PRICE_LOOKUP_KEY, nickname: "Tapped In monthly", metadata: { app: "tappedin" } });
  did("price", price.id);
}
result.price_id = price?.id ?? null;

// ---------- coupons ----------
const couponDefs = new Map();
couponDefs.set("TAPPEDIN_FREE_1Y", { id: "TAPPEDIN_FREE_1Y", name: "Tapped In free for 1 year", percent_off: 100, duration: "repeating", duration_in_months: 12 });
couponDefs.set("TAPPEDIN_FREE", { id: "TAPPEDIN_FREE", name: "Tapped In free forever", percent_off: 100, duration: "forever" });
for (const c of inv.coupons || []) {
  if (couponDefs.has(c.id)) continue;
  const d = { id: c.id, name: c.name || c.id };
  if (c.percent_off != null) d.percent_off = c.percent_off; else if (c.amount_off != null) { d.amount_off = c.amount_off; d.currency = c.currency || "usd"; }
  d.duration = c.duration; if (c.duration === "repeating") d.duration_in_months = c.duration_in_months;
  if (c.max_redemptions) d.max_redemptions = c.max_redemptions;
  if (c.redeem_by && c.redeem_by * 1000 > Date.now()) d.redeem_by = c.redeem_by;
  if (c.metadata && Object.keys(c.metadata).length) d.metadata = c.metadata;
  couponDefs.set(c.id, d);
}
for (const d of couponDefs.values()) {
  try { await stripe.coupons.retrieve(d.id); had("coupon", d.id); }
  catch (e) {
    if (e?.code !== "resource_missing") throw e;
    if (!dry) { await stripe.coupons.create(d); }
    did("coupon", d.id + " (" + (d.percent_off != null ? d.percent_off + "%" : d.amount_off) + " off, " + d.duration + (d.duration_in_months ? " " + d.duration_in_months + "mo" : "") + ")");
  }
}

// ---------- per-person promotion codes ----------
// Each person gets their own code (never a shared public one). Codes keep their text and handle lock (metadata.x_handle).
// A code that was already used up in the OLD account is recreated fresh here (this is a new account, so nobody has redeemed anything yet).
for (const p of [...BUILTIN_CODES, ...(inv.promotion_codes || [])]) {
  const code = p.code;
  const existing = (await stripe.promotionCodes.list({ code, limit: 5 })).data;
  if (existing.length) { had("promotion code", code); continue; }
  const params = { code, active: p.active !== false, promotion: { type: "coupon", coupon: p.coupon } };
  if (p.max_redemptions) params.max_redemptions = p.max_redemptions;
  if (p.expires_at && p.expires_at * 1000 > Date.now()) params.expires_at = p.expires_at;
  if (p.metadata && Object.keys(p.metadata).length) params.metadata = p.metadata;
  if (p.restrictions) {
    const r = {};
    if (p.restrictions.first_time_transaction) r.first_time_transaction = true;
    if (p.restrictions.minimum_amount) { r.minimum_amount = p.restrictions.minimum_amount; r.minimum_amount_currency = p.restrictions.minimum_amount_currency || "usd"; }
    if (Object.keys(r).length) params.restrictions = r;
  }
  if (!dry) await stripe.promotionCodes.create(params);
  did("promotion code", code + " -> " + p.coupon + (p.metadata?.x_handle ? " (locked to @" + p.metadata.x_handle + ")" : ""));
}

// ---------- customer portal configuration ----------
let portal = null;
for await (const c of stripe.billingPortal.configurations.list({ limit: 100 })) if (c.metadata?.app === "tappedin" && c.active) { portal = c; break; }
if (portal) had("portal configuration", portal.id);
else if (!dry) {
  portal = await stripe.billingPortal.configurations.create({
    business_profile: { headline: "Tapped In billing" },
    default_return_url: "https://tappedin.fun/dashboard/billing",
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email"] },
      subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: false } },
    },
    metadata: { app: "tappedin" },
  });
  did("portal configuration", portal.id);
}

// ---------- webhook endpoint ----------
let hook = null;
for await (const w of stripe.webhookEndpoints.list({ limit: 100 })) if (w.url === WEBHOOK_URL) { hook = w; break; }
if (hook) {
  had("webhook", hook.id);
  const missing = EVENTS.filter((e) => !hook.enabled_events.includes(e) && !hook.enabled_events.includes("*"));
  if (missing.length && !dry) { await stripe.webhookEndpoints.update(hook.id, { enabled_events: EVENTS }); did("webhook events updated", missing.join(", ")); }
  result.notes.push("The webhook already existed, so its signing secret can't be shown again. Roll it in the dashboard if you need it.");
} else if (!dry) {
  hook = await stripe.webhookEndpoints.create({ url: WEBHOOK_URL, enabled_events: EVENTS, description: "Tapped In production webhook" });
  did("webhook", hook.id);
  fs.writeFileSync(secretsOut, JSON.stringify({ webhook_secret: hook.secret }), { mode: 0o600 });
  log("  webhook signing secret saved to a private file:", secretsOut, "(delete it after setting STRIPE_WEBHOOK_SECRET)");
}
result.webhook_id = hook?.id ?? null;
result.webhook_events = EVENTS;
result.portal_configuration = portal?.id ?? null;

if (!dry) fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
log("\nDone.", "price:", result.price_id, "| webhook:", result.webhook_id, "| portal:", result.portal_configuration);
if (result.notes.length) log("Notes:\n - " + result.notes.join("\n - "));
