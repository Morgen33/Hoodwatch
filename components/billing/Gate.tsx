import Link from "next/link";
import { getEntitlement } from "@/lib/billing/entitlements";
import { FEATURE_NAME, PRICE, TRIAL_DAYS, planAllows, type Feature } from "@/lib/billing/plans";

/** The card shown instead of a locked feature. */
export function UpgradeCard({ feature, compact }: { feature: Feature; compact?: boolean }) {
  return (
    <div className={`card ${compact ? "" : "max-w-xl"} space-y-2`}>
      <div className="flex items-center gap-2">
        <span aria-hidden>🔒</span>
        <span className="font-bold">{FEATURE_NAME[feature]} comes with the full Tapped In plan</span>
      </div>
      <p className="text-sm muted">
        ${PRICE}/month for everything, with {TRIAL_DAYS} days free and no card to start. Or hold one HER ERA and it&apos;s free.
        Your data is all still here and comes back the moment you unlock.
      </p>
      <Link className="btn btn-primary" href="/dashboard/billing">See what&apos;s included</Link>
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
