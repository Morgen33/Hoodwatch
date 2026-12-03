"use server";
import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/supabase/server";
import { normalizeEmoji } from "@/lib/emoji";
import type { SponsorTag } from "@/lib/sponsor";
import { can } from "@/lib/billing/entitlements";

const clean = (t: SponsorTag) => {
  const emoji = normalizeEmoji(String(t.emoji ?? ""));
  const brand = String(t.brand ?? "").trim().slice(0, 80) || "Sponsor";
  const spaces = String(t.spaces ?? "").slice(0, 4000);
  return emoji ? { brand, emoji, spaces } : null;
};

/** Saves (or updates) a sponsor tag on the signed-in host's account. */
export async function saveSponsorTag(t: SponsorTag): Promise<{ ok: boolean }> {
  const { supabase, user } = await getUser();
  const row = clean(t);
  if (!user || !row) return { ok: false };
  if (!(await can("sponsor_tags"))) return { ok: false };
  const { error } = await supabase.from("sponsor_tags").upsert({ host_id: user.id, ...row }, { onConflict: "host_id,brand,emoji" });
  revalidatePath("/dashboard/sponsors");
  return { ok: !error };
}

export async function deleteSponsorTag(t: { brand: string; emoji: string }): Promise<{ ok: boolean }> {
  const { supabase, user } = await getUser();
  if (!user) return { ok: false };
  if (!(await can("sponsor_tags"))) return { ok: false };
  const { error } = await supabase.from("sponsor_tags").delete().eq("host_id", user.id).eq("brand", t.brand).eq("emoji", t.emoji);
  revalidatePath("/dashboard/sponsors");
  return { ok: !error };
}

/** Moves tags saved in a browser onto the account. Existing account tags with the same name and emoji win. */
export async function importSponsorTags(tags: SponsorTag[]): Promise<{ ok: boolean }> {
  const { supabase, user } = await getUser();
  if (!user) return { ok: false };
  const rows = tags.slice(0, 50).map(clean).filter((r): r is NonNullable<typeof r> => !!r).map((r) => ({ host_id: user.id, ...r }));
  if (!rows.length) return { ok: true };
  const { error } = await supabase.from("sponsor_tags").upsert(rows, { onConflict: "host_id,brand,emoji", ignoreDuplicates: true });
  revalidatePath("/dashboard/sponsors");
  return { ok: !error };
}
