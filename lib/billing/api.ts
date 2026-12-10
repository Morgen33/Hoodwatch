import { getEntitlement } from "./entitlements";
import { FEATURE_NAME, planAllows, type Feature } from "./plans";

/** For API routes: a 402 response if the signed-in host's plan doesn't include `feature`, otherwise null. */
export async function apiLocked(feature: Feature): Promise<Response | null> {
  const e = await getEntitlement();
  if (planAllows(e.plan, feature)) return null;
  return new Response(`${FEATURE_NAME[feature]} comes with the full Tapped In plan. Unlock it at /dashboard/billing`, {
    status: 402,
  });
}
