// Run: node --test test/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { CODE_MESSAGES } from "../lib/billing/codes.ts";
import { codeBoxProblemQuery, typedPromo } from "../lib/billing/promoBox.ts";

test("typed promo codes are trimmed and capped like ?promo= links", () => {
  assert.equal(typedPromo("  SAVE10  "), "SAVE10");
  assert.equal(typedPromo("x".repeat(80)).length, 64);
});

test("an empty code-box submit stays on Plan & billing", () => {
  assert.equal(codeBoxProblemQuery({ typed: "   ", rateLimited: false, problem: null, notYours: false }), "code=empty");
  assert.equal(CODE_MESSAGES.empty, "Type a promo code first.");
});

test("an invalid or locked code stays on Plan & billing with the typed code", () => {
  assert.equal(
    codeBoxProblemQuery({ typed: "NOPE", rateLimited: false, problem: "unknown", notYours: false }),
    "promo=NOPE&code=unknown",
  );
  assert.equal(
    codeBoxProblemQuery({ typed: "MINE", rateLimited: false, problem: null, notYours: true }),
    "promo=MINE&code=notyours",
  );
  assert.equal(
    codeBoxProblemQuery({ typed: "WAIT", rateLimited: true, problem: null, notYours: false }),
    "promo=WAIT&code=slow",
  );
  assert.match(CODE_MESSAGES.unknown, /don't recognize/);
  assert.match(CODE_MESSAGES.notyours, /different X account/);
});

test("a valid code for this account continues to checkout", () => {
  assert.equal(codeBoxProblemQuery({ typed: "TESTFREE1Y", rateLimited: false, problem: null, notYours: false }), null);
});
