import type { CodeProblem } from "./codes";

/** Trim a typed promo code the same way checkout and ?promo= links do. */
export function typedPromo(raw: string): string {
  return raw.trim().slice(0, 64);
}

/**
 * When someone submits the Plan & billing code box, stay on that page with a plain message
 * if the code can't be pre-applied. Null means checkout should continue (valid code, or no box submit).
 * Stripe Checkout is still where a code is actually applied.
 */
export function codeBoxProblemQuery(opts: {
  typed: string;
  rateLimited: boolean;
  problem: CodeProblem | null;
  notYours: boolean;
}): string | null {
  const promo = typedPromo(opts.typed);
  const q = new URLSearchParams();
  if (!promo) {
    q.set("code", "empty");
    return q.toString();
  }
  q.set("promo", promo);
  if (opts.rateLimited) {
    q.set("code", "slow");
    return q.toString();
  }
  if (opts.problem) {
    q.set("code", opts.problem);
    return q.toString();
  }
  if (opts.notYours) {
    q.set("code", "notyours");
    return q.toString();
  }
  return null;
}
