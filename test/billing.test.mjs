// Run: node --test test/*.test.mjs   (Node 22.18+ strips the TypeScript types itself)
import test from "node:test";
import assert from "node:assert/strict";
import { subscriptionIsLive, paywallState, billingConfigMissing, isAdminHandle, PAST_DUE_GRACE_MS, ACTIVE_SLACK_MS } from "../lib/billing/access.ts";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const iso = (ms) => new Date(ms).toISOString();

test("a trial is live until trial_end, then not", () => {
  assert.equal(subscriptionIsLive({ status: "trialing", trial_end: iso(NOW + 1000) }, NOW), true);
  assert.equal(subscriptionIsLive({ status: "trialing", trial_end: iso(NOW - 1000) }, NOW), false);
});
test("an active row survives a day of webhook lag, no more", () => {
  assert.equal(subscriptionIsLive({ status: "active", current_period_end: iso(NOW - ACTIVE_SLACK_MS + 1000) }, NOW), true);
  assert.equal(subscriptionIsLive({ status: "active", current_period_end: iso(NOW - ACTIVE_SLACK_MS - 1000) }, NOW), false);
});
test("past_due keeps access for 3 days from when it went past_due", () => {
  assert.equal(subscriptionIsLive({ status: "past_due", past_due_since: iso(NOW - PAST_DUE_GRACE_MS + 1000) }, NOW), true);
  assert.equal(subscriptionIsLive({ status: "past_due", past_due_since: iso(NOW - PAST_DUE_GRACE_MS - 1000) }, NOW), false);
});
test("canceled, unpaid, incomplete and missing rows are never live; comped always is", () => {
  for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", null]) assert.equal(subscriptionIsLive({ status }, NOW), false);
  assert.equal(subscriptionIsLive(null, NOW), false);
  assert.equal(subscriptionIsLive({ status: "incomplete", comped: true }, NOW), true);
});
const full = { STRIPE_SECRET_KEY: "x", STRIPE_WEBHOOK_SECRET: "y", SUPABASE_SERVICE_ROLE_KEY: "z" };
test("the paywall is on when configured, off only when explicitly switched off", () => {
  assert.equal(paywallState(full).enforced, true);
  assert.equal(paywallState({ ...full, TAPPEDIN_PAYWALL: "off" }).enforced, false);
});
test("half-configured production or a live key fails closed; local dev stays open", () => {
  assert.deepEqual(billingConfigMissing({ STRIPE_SECRET_KEY: "x" }), ["STRIPE_WEBHOOK_SECRET", "SUPABASE_SERVICE_ROLE_KEY"]);
  assert.equal(paywallState({ VERCEL_ENV: "production", STRIPE_SECRET_KEY: "x" }).enforced, true);
  assert.equal(paywallState({ STRIPE_SECRET_KEY: "sk_live_abc" }).enforced, true);
  assert.equal(paywallState({ VERCEL_ENV: "development" }).enforced, false);
});
test("admin handles default to the two owner accounts and ignore case and @", () => {
  assert.equal(isAdminHandle("@AiArsenals", {}), true);
  assert.equal(isAdminHandle("web3womensday", {}), true);
  assert.equal(isAdminHandle("someoneelse", {}), false);
  assert.equal(isAdminHandle("someoneelse", { TAPPEDIN_ADMIN_HANDLES: "someoneelse" }), true);
  assert.equal(isAdminHandle(null, {}), false);
});
