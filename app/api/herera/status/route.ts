import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { HerEraError, refreshHolderIfStale } from "@/lib/herera/holder";

// The host's linked wallet and how many HER ERA currently unlock their plan. Also refreshes holder status.
export async function GET(req: Request) {
  // The panel loads this on every visit, and each full check reads the whole collection's transfer logs from a public RPC.
  // So a visit re-checks at most every 10 minutes per account; the "check again" button (?force=1) at most once a minute.
  const force = new URL(req.url).searchParams.get("force") === "1";
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const enabled = !!createAdminClient();
  const { data: wallets } = await supabase.from("her_era_wallets").select("address, held, last_checked_at").eq("user_id", user.id);
  if (!enabled || !wallets?.length) return NextResponse.json({ enabled, wallets: wallets ?? [], held: 0, plan: null });
  try {
    const h = await refreshHolderIfStale(user.id, force ? 60_000 : 10 * 60_000);
    const { data: fresh } = await supabase.from("her_era_wallets").select("address, held, last_checked_at").eq("user_id", user.id);
    if (h) return NextResponse.json({ enabled, wallets: fresh ?? wallets, held: h.held, plan: h.plan });
    // Checked recently: answer from what that check saved.
    const { data: acc } = await supabase.from("her_era_access").select("held, access_plan").eq("user_id", user.id).maybeSingle();
    return NextResponse.json({ enabled, wallets: fresh ?? wallets, held: acc?.held ?? 0, plan: acc?.access_plan ?? null });
  } catch (e) {
    const msg = e instanceof HerEraError ? e.message : "Couldn't read the chain just now.";
    return NextResponse.json({ enabled, wallets, held: 0, plan: null, warning: msg });
  }
}
