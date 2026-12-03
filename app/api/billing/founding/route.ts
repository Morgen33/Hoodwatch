import { foundingSpotsLeft } from "@/lib/billing/stripe";
import { FOUNDING_LIMIT } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";

// Public: how many of the 25 founding spots are left. Powers the live counter on the landing page.
export async function GET() {
  const left = await foundingSpotsLeft();
  return Response.json({ left, total: FOUNDING_LIMIT }, { headers: { "cache-control": "public, max-age=15, s-maxage=15" } });
}
