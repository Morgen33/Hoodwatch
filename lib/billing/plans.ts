// Plans, prices and which plan unlocks what. Safe to import from client or server code.

export type Plan = "free" | "host" | "pro";
export type PaidPlan = Exclude<Plan, "free">;

// There is one paid plan, "Tapped In", with everything included. Internally it is stored as "pro"
// (older rows may still say "host"); anything that isn't "free" gets the whole plan.
export const FREE_SPACE_LIMIT = 3;
/** Dollars per month for the one paid plan. */
export const PRICE = 12;
/** Free trial length, in days, for a new subscription. */
export const TRIAL_DAYS = 14;
/**
 * THE switch for collecting a card up front. false: the trial starts with no card, and if none is added before it ends
 * the plan drops back to Free. true: Checkout asks for a card and it is charged when the trial ends.
 * Either way, a 100%-off promo code never needs a card (see app/api/billing/checkout/route.ts).
 */
export const CARD_UP_FRONT = false;

/** The one sentence about the trial, used everywhere so it never disagrees with itself. */
export const TRIAL_SENTENCE = CARD_UP_FRONT
  ? `${TRIAL_DAYS} days free, then $${PRICE}/month. Cancel before day ${TRIAL_DAYS} and you pay nothing.`
  : `${TRIAL_DAYS} days free, no card to start. Add a card before day ${TRIAL_DAYS} to keep it ($${PRICE}/month), or it drops back to Free. Nothing is ever charged without a card.`;

/** What Free gets, in plain words. Kept here so the landing page, billing page and extension page say the same thing. */
export const FREE_FEATURES = [
  "Live emoji totals in the extension while you're in a Space",
  `Your last ${FREE_SPACE_LIMIT} Spaces on your dashboard: leaderboard, emoji totals and timeline`,
  "A public share page for a Space",
];

/** Everything the paid plan adds, in plain words. [title, what it means]. */
export const PAID_FEATURES: [string, string][] = [
  ["Who reacted, live, in the extension", "The panel on x.com shows each reaction with the account that sent it, as it happens."],
  ["Live leaderboard in the extension", "Your top reactors ranked while you're still talking."],
  ["Giveaway picker", "Pick a random winner from everyone who reacted, or whoever sent the most of one emoji. Reroll and leave out your co-hosts."],
  ["Post to Jumbotron", "Makes a card of your top reactors and opens a ready-to-post draft on X, so you can pin it to the Space's Jumbotron (the pinned post everyone in the Space sees). You post it yourself."],
  ["Every Space you've ever tracked", `Not just the last ${FREE_SPACE_LIMIT}. Nothing is deleted on Free; it all comes back.`],
  ["Recap pack", "Shareable images and draft thank-you posts for your top reactors after each Space."],
  ["Regulars and supporter profiles", "Who keeps coming back, who's new, and who quietly stopped showing up, with a page per person."],
  ["Community and Compare", "Your audience across all your Spaces, and side-by-side numbers for any Spaces you pick."],
  ["Allowlists", "A sign-up page where people who reacted enough can submit a wallet address, so you can reward your real supporters with a mint spot or airdrop. Export the list in one click."],
  ["Sponsor reports and sponsor tags", "Tag a sponsor's emoji and get a PDF or CSV of who used it, how often, and in which Spaces."],
  ["Embeddable live leaderboard", "Put your Space's leaderboard on your own site or stream."],
  ["CSV exports", "Download your reactions, regulars and Space summaries."],
];

export type Feature =
  | "history"
  | "giveaway"
  | "recap"
  | "community"
  | "compare"
  | "regulars"
  | "supporters"
  | "allowlists"
  | "exports"
  | "sponsors"
  | "sponsor_tags"
  | "embed";

/** Every feature is on the one paid plan. "host" is the lowest paid rank, so old Host rows and new rows both unlock all of it. */
export const FEATURE_PLAN: Record<Feature, PaidPlan> = {
  history: "host",
  giveaway: "host",
  recap: "host",
  community: "host",
  compare: "host",
  regulars: "host",
  supporters: "host",
  allowlists: "host",
  exports: "host",
  sponsors: "host",
  sponsor_tags: "host",
  embed: "host",
};

export const FEATURE_NAME: Record<Feature, string> = {
  history: "Your full Space history",
  giveaway: "The giveaway picker",
  recap: "The recap pack",
  community: "Community",
  compare: "Compare",
  regulars: "Regulars",
  supporters: "Supporter profiles",
  allowlists: "Allowlists",
  exports: "CSV exports",
  sponsors: "Sponsor reports",
  sponsor_tags: "Sponsor tags",
  embed: "The embeddable leaderboard",
};

const RANK: Record<Plan, number> = { free: 0, host: 1, pro: 2 };

export function planAllows(plan: Plan, feature: Feature) {
  return RANK[plan] >= RANK[FEATURE_PLAN[feature]];
}

export const PLAN_NAME: Record<Plan, string> = { free: "Free", host: "Tapped In", pro: "Tapped In" };

/** Stripe statuses that still get the paid features. past_due keeps access while Stripe retries the card. */
export const LIVE_STATUSES = ["trialing", "active", "past_due"];

/** What the Chrome extension unlocks. Free sees the live emoji counts only; everything else needs a plan. */
export type ExtensionFeature = "feed" | "leaderboard" | "giveaway" | "post";

export const EXTENSION_FEATURE_PLAN: Record<ExtensionFeature, PaidPlan> = {
  feed: "host",
  leaderboard: "host",
  giveaway: "host",
  post: "host",
};

export function extensionFeatures(plan: Plan): Record<ExtensionFeature, boolean> {
  const out = {} as Record<ExtensionFeature, boolean>;
  for (const f of Object.keys(EXTENSION_FEATURE_PLAN) as ExtensionFeature[]) out[f] = RANK[plan] >= RANK[EXTENSION_FEATURE_PLAN[f]];
  return out;
}
