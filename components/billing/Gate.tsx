import Link from "next/link";
import { getEntitlement } from "@/lib/billing/entitlements";
import { FEATURE_NAME, FEATURE_PLAN, PLAN_NAME, PRICE, TRIAL_DAYS, planAllows, type Feature } from "@/lib/billing/plans";

/** The card shown instead of a locked feature. */
export function UpgradeCard({ feature, compact }: { feature: Feature; compact?: boolean }) {
  const need = FEATURE_PLAN[feature];
  return (
    <div className={`card ${compact ? "" : "max-w-xl"} space-y-2`}>
      <div className="flex items-center gap-2">
        <span aria-hidden>🔒</span>
        <span className="font-bold">{FEATURE_NAME[feature]} is on the {PLAN_NAME[need]} plan</span>
      </div>
      <p className="text-sm muted">
        {need === "pro"
          ? `Pro is $${PRICE.pro}/month and covers sponsor reports, sponsor tags and the embeddable leaderboard, on top of everything in Host.`
          : `Host is $${PRICE.host}/month and opens up your full history, giveaways, recaps, Community and Compare.`}{" "}
        Your first {TRIAL_DAYS[need]} days are free, and your data is all still here.
      </p>
      <Link className="btn btn-primary" href="/dashboard/billing">See plans</Link>
    </div>
  );
}

/** Returns an upgrade card if the signed-in host's plan doesn't include `feature`, otherwise null. */
export async function lockedFor(feature: Feature) {
  const e = await getEntitlement();
  if (planAllows(e.plan, feature)) return null;
  return (
    <div className="space-y-4">
      <UpgradeCard feature={feature} />
    </div>
  );
}
