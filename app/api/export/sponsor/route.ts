import { toCSV } from "@/lib/format";
import { getUser } from "@/lib/supabase/server";
import { baseEmoji } from "@/lib/emoji";
import { loadSponsor, parseSponsorQuery } from "@/lib/sponsor";
import { userKey } from "@/lib/stats";
import { apiLocked } from "@/lib/billing/api";

// Sponsor report as CSV: one row per supporter (default) or every matching reaction (format=log).
export async function GET(req: Request) {
  const { user } = await getUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const locked = await apiLocked("sponsors");
  if (locked) return locked;
  const url = new URL(req.url);
  const q = parseSponsorQuery(Object.fromEntries(url.searchParams));
  if (!q.emoji) return new Response("Pick an emoji", { status: 400 });
  const { spaces, rows, report } = await loadSponsor(q);
  const byId = new Map(spaces.map((s) => [s.id, s]));
  const safeBrand = (q.brand || "sponsor").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sponsor";
  const log = url.searchParams.get("format") === "log";

  let out: unknown[][];
  if (log) {
    out = [["time_iso", "space_title", "space_id", "username", "display_name", "emoji", "counted_as"]];
    for (const r of rows) {
      if (baseEmoji(r.emoji) !== q.emoji) continue;
      const s = byId.get(r.space);
      out.push([new Date(r.t).toISOString(), s?.title ?? "", s?.space_id ?? "", r.user ?? "", r.name ?? "", r.emoji, q.emoji]);
    }
  } else {
    out = [["rank", "username", "display_name", "emoji", "sent", "spaces", "profile"]];
    // full list, not just the top 100 in the on-screen report
    const m = new Map<string, { name: string | null; n: number; sp: Set<string> }>();
    for (const r of rows) {
      const u = userKey(r.user);
      if (!u || baseEmoji(r.emoji) !== q.emoji) continue;
      const p = m.get(u) ?? { name: r.name, n: 0, sp: new Set<string>() };
      p.n++;
      p.sp.add(r.space);
      m.set(u, p);
    }
    [...m].sort((a, b) => b[1].n - a[1].n).forEach(([u, p], i) => out.push([i + 1, u, p.name ?? "", q.emoji, p.n, p.sp.size, `https://x.com/${u}`]));
    void report;
  }
  return new Response(toCSV(out), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="tappedin-${safeBrand}-${log ? "log" : "supporters"}.csv"`,
    },
  });
}
