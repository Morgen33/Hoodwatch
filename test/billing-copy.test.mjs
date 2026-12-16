// Run: node --test test/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  PAID_CHECKOUT_NOTE,
  FREE_CODE_CHECKOUT_NOTE,
  TRIAL_CONFIRM,
  SUBSCRIBE_NOW_CONFIRM,
  PROMO_CONFIRM,
  billingStatusNote,
  checkoutCoveredByCode,
  confirmPageHtml,
  confirmPageParagraph,
} from "../lib/billing/copy.ts";

const base = { payNowFailed: false, checkout: null, coveredByFreeCode: false, card: null, portal: null };

test("a paid $10 return still says the first month is paid", () => {
  assert.equal(PAID_CHECKOUT_NOTE, "You're subscribed. Your first month is paid, and everything stays unlocked.");
  assert.equal(billingStatusNote({ ...base, checkout: "paid", coveredByFreeCode: false }), PAID_CHECKOUT_NOTE);
});

test("a free promo return says the code covered it and nothing was charged", () => {
  assert.equal(FREE_CODE_CHECKOUT_NOTE, "You're in. Your promo code covered it, and nothing was charged.");
  const note = billingStatusNote({ ...base, checkout: "paid", coveredByFreeCode: true });
  assert.equal(note, FREE_CODE_CHECKOUT_NOTE);
  assert.equal(note.includes("paid"), false);
  assert.equal(note.includes("first month"), false);
});

test("a $0 subscription checkout with a discount counts as covered; a real charge and a card setup do not", () => {
  assert.equal(checkoutCoveredByCode({ mode: "subscription", amount_total: 0, total_details: { amount_discount: 1000 } }), true);
  assert.equal(checkoutCoveredByCode({ mode: "subscription", amount_total: 1000, total_details: { amount_discount: 0 } }), false);
  assert.equal(checkoutCoveredByCode({ mode: "subscription", amount_total: 500, total_details: { amount_discount: 500 } }), false);
  assert.equal(checkoutCoveredByCode({ mode: "subscription", amount_total: 0, total_details: { amount_discount: 0 } }), false);
  assert.equal(checkoutCoveredByCode({ mode: "subscription", amount_total: 0, total_details: null }), false);
  assert.equal(checkoutCoveredByCode({ mode: "setup", amount_total: null, total_details: null }), false);
});

test("other billing notes stay put, and a failed pay-now wins over a free-code flag", () => {
  assert.equal(
    billingStatusNote({ ...base, checkout: "success" }),
    "You're in. Everything is unlocked, and nothing has been charged.",
  );
  assert.equal(
    billingStatusNote({ ...base, checkout: "paid", coveredByFreeCode: true, payNowFailed: true }),
    "Stripe didn't finish saving that card. Nothing was charged. Try \"Pay now\" again in a minute.",
  );
  assert.equal(billingStatusNote({ ...base, card: "added" }), "Card added. Your plan carries on when the trial or code ends.");
  assert.equal(billingStatusNote({ ...base, checkout: "canceled" }), "No problem, nothing was charged. Your plan didn't change.");
  assert.equal(billingStatusNote({ ...base, portal: "none" }), "You don't have a subscription to manage yet.");
});

test("a promo confirm page does not promise a trial, and still has one POST button", () => {
  const html = confirmPageHtml({ promo: "TESTFREE1Y", mode: "" });
  const doc = new JSDOM(html).window.document;
  assert.equal(confirmPageParagraph("", "TESTFREE1Y"), PROMO_CONFIRM);
  assert.equal(doc.querySelector("main p").textContent, PROMO_CONFIRM);
  assert.equal(html.includes("14-day"), false);
  assert.equal(html.includes("free trial"), false);
  assert.equal(html.includes("Hoodwatch"), false);
  assert.equal(html.includes("Hoodstreet"), false);
  assert.equal(doc.querySelectorAll("button").length, 1);
  assert.equal(doc.querySelector("button").type, "submit");
  assert.equal(doc.querySelector("button").textContent, "Continue");
  const form = doc.querySelector("form");
  assert.equal(form.getAttribute("method"), "post");
  assert.equal(form.getAttribute("action"), "/api/billing/checkout");
  assert.equal(form.querySelector("input[name=promo]").value, "TESTFREE1Y");
  assert.equal(form.querySelector("input[name=mode]").value, "");
});

test("no promo still offers the 14-day trial, and subscribe-now still says $10", () => {
  assert.equal(confirmPageParagraph("", ""), TRIAL_CONFIRM);
  assert.equal(TRIAL_CONFIRM, "Start your 14-day free trial. No card needed.");
  const trial = new JSDOM(confirmPageHtml({ promo: "", mode: "" })).window.document;
  assert.equal(trial.querySelector("main p").textContent, TRIAL_CONFIRM);
  assert.equal(trial.querySelector("button").textContent, "Continue");

  const now = "Subscribe now: $10/month, billed through Stripe.";
  assert.equal(SUBSCRIBE_NOW_CONFIRM, now);
  assert.equal(confirmPageParagraph("now", ""), now);
  assert.equal(confirmPageParagraph("now", "TESTFREE1Y"), `${now} Your promo code is filled in.`);
  const paid = new JSDOM(confirmPageHtml({ promo: "", mode: "now" })).window.document;
  assert.equal(paid.querySelector("main p").textContent, now);
  assert.equal(paid.querySelector("button").textContent, "Continue to checkout");
});

test("the confirm page escapes a promo code instead of treating it as HTML", () => {
  const html = confirmPageHtml({ promo: `"><script>`, mode: "a&b" });
  assert.equal(html.includes(`"><script>`), false);
  const doc = new JSDOM(html).window.document;
  assert.equal(doc.querySelector("input[name=promo]").value, `"><script>`);
  assert.equal(doc.querySelector("input[name=mode]").value, "a&b");
  assert.equal(doc.querySelector("script"), null);
});
