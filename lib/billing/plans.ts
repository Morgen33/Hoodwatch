// Plans, prices and which plan unlocks what. Safe to import from client or server code.

export type Plan = "free" | "host" | "pro";
export type PaidPlan = Exclude<Plan, "free">;

export const FREE_SPACE_LIMIT = 3;
export const PRICE = { host: 7, pro: 17 } as const;
/** Free trial length, in days, for a new Host or Pro subscription. */
export const TRIAL_DAYS = { host: 7, pro: 10 } as const;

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

/** The cheapest plan that includes each feature. */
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
  sponsors: "pro",
  sponsor_tags: "pro",
  embed: "pro",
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

export const PLAN_NAME: Record<Plan, string> = { free: "Free", host: "Host", pro: "Pro" };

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
