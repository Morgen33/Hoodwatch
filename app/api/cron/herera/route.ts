import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshHolder } from "@/lib/herera/holder";

// Daily: re-check every linked wallet so the holder price only stays on while someone still holds a HER ERA.
// Vercel Cron sends "Authorization: Bearer $CRON_SECRET"; without that secret set, this does nothing.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = createAdminClient();
  if (!db) return NextResponse.json({ skipped: "no service key" });
  const { data } = await db.from("her_era_wallets").select("user_id");
  const users = [...new Set((data ?? []).map((r) => r.user_id as string))];
  let checked = 0, dropped = 0;
  for (const u of users) {
    try {
      const r = await refreshHolder(u);
      checked++;
      if (!r.holder) dropped++;
    } catch (e) {
      console.error("holder recheck failed", u, e instanceof Error ? e.message : e);
    }
  }
  return NextResponse.json({ checked, notHolding: dropped });
}
