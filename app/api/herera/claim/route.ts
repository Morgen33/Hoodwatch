import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { HerEraError, claimMintAccess } from "@/lib/herera/holder";

// Turns unused HER ERA mints into free Host (1 mint) or Pro (3 mints) time.
export async function POST(req: Request) {
  const { user } = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const plan = body.plan === "pro" ? "pro" : "host";
  try {
    return NextResponse.json({ ok: true, ...(await claimMintAccess(user.id, plan)) });
  } catch (e) {
    if (e instanceof HerEraError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("her era claim failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't read the chain just now. Try again in a minute." }, { status: 502 });
  }
}
