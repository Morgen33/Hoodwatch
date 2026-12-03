import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { HerEraError, refreshHolder } from "@/lib/herera/holder";

// The host's linked wallet and how many HER ERA currently unlock their plan. Also refreshes holder status.
export async function GET() {
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const enabled = !!createAdminClient();
  const { data: wallets } = await supabase.from("her_era_wallets").select("address, held, last_checked_at").eq("user_id", user.id);
  if (!enabled || !wallets?.length) return NextResponse.json({ enabled, wallets: wallets ?? [], held: 0, plan: null });
  try {
    const h = await refreshHolder(user.id);
    const { data: fresh } = await supabase.from("her_era_wallets").select("address, held, last_checked_at").eq("user_id", user.id);
    return NextResponse.json({ enabled, wallets: fresh ?? wallets, held: h.held, plan: h.plan });
  } catch (e) {
    const msg = e instanceof HerEraError ? e.message : "Couldn't read the chain just now.";
    return NextResponse.json({ enabled, wallets, held: 0, plan: null, warning: msg });
  }
}
