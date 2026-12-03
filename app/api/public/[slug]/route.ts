import { getPublicSpace, liveSlice } from "@/lib/public-space";

// Public, read-only numbers for a Space the host made public. Same data as the /s/ page.
export async function GET(_req: Request, ctx: RouteContext<"/api/public/[slug]">) {
  const { slug } = await ctx.params;
  const s = await getPublicSpace(slug);
  if (!s) return Response.json({ found: false }, { status: 404, headers: { "Cache-Control": "public, max-age=30" } });
  return Response.json(
    { found: true, ...liveSlice(s), at: Date.now() },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=4, stale-while-revalidate=10", "Access-Control-Allow-Origin": "*" } },
  );
}
