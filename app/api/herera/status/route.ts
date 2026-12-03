import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { HerEraError, refreshHolder, unclaimedMints } from "@/lib/herera/holder";

// The host's linked wallets, what they hold, and how many paid mints are still unused. Also refreshes holder status.
export async function GET() {
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const enabled = !!createAdminClient();
  const { data: wallets } = await supabase.from("her_era_wallets").select("address, held, last_checked_at").eq("user_id", user.id);
  if (!enabled || !wallets?.length) return NextResponse.json({ enabled, wallets: wallets ?? [], unclaimed: 0, holder: false });
  try {
    const [h, open] = await Promise.all([refreshHolder(user.id), unclaimedMints(user.id)]);
    const { data: fresh } = await supabase.from("her_era_wallets").select("address, held, last_checked_at").eq("user_id", user.id);
    return NextResponse.json({ enabled, wallets: fresh ?? wallets, unclaimed: open.length, unclaimedIds: open.map((m) => m.tokenId), holder: h.holder });
  } catch (e) {
    const msg = e instanceof HerEraError ? e.message : "Couldn't read the chain just now.";
    return NextResponse.json({ enabled, wallets, unclaimed: 0, holder: wallets.some((w) => w.held > 0), warning: msg });
  }
}
