import { getUser } from "@/lib/supabase/server";
import { toCSV } from "@/lib/format";
import { SPACE_REACTIONS, baseEmoji, giveawayEmojiChoices } from "@/lib/emoji";
import { apiLocked } from "@/lib/billing/api";
import { ROLE_LABEL, loadParticipants, roleByHandle } from "@/lib/participants";

type Person = { handle: string | null; name: string | null; total: number; emojis: Map<string, number>; first: number; last: number };

function zoneOf(tz: string | null): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return "UTC";
  }
}

function stamp(t: number, tz: string, withZone = true) {
  return new Date(t).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(withZone ? { timeZoneName: "short" } : {}),
    timeZone: tz,
  });
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "space";
}

/** Per-emoji totals and per-reactor counts for one Space. Only the signed-in owner can download this. */
export async function GET(req: Request, ctx: RouteContext<"/api/export/space/[id]/summary">) {
  const { id } = await ctx.params;
  const tz = zoneOf(new URL(req.url).searchParams.get("tz"));
  const { supabase, user } = await getUser();
  if (!user) return new Response("Sign in first", { status: 401 });
  const locked = await apiLocked("exports");
  if (locked) return locked;

  const [{ data: space }, { data: analytics }] = await Promise.all([
    supabase.from("spaces").select("space_id, title, started_at").eq("id", id).maybeSingle(),
    supabase.rpc("space_analytics", { p_space: id }),
  ]);
  if (!space) return new Response("Not found", { status: 404 });

  const host = (analytics as { host?: { handle?: string | null } } | null)?.host?.handle ?? null;
  const people = new Map<string, Person>();
  const emojiTotals = new Map<string, number>();
  let total = 0;

  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("reactions")
      .select("reacted_at, x_username, x_display_name, x_user_id, emoji")
      .eq("space_uuid", id)
      .order("reacted_at")
      .order("id")
      .range(from, from + 999);
    if (error) return new Response(error.message, { status: 500 });
    for (const r of data ?? []) {
      const e = baseEmoji(String(r.emoji ?? ""));
      if (!e) continue;
      const t = +new Date(r.reacted_at as string);
      emojiTotals.set(e, (emojiTotals.get(e) || 0) + 1);
      total++;
      const handle = (r.x_username as string | null) || null;
      const key = handle ? handle.replace(/^@/, "").toLowerCase() : r.x_user_id ? `id:${r.x_user_id}` : "anon";
      const p = people.get(key);
      if (!p) {
        people.set(key, { handle, name: (r.x_display_name as string | null) || null, total: 1, emojis: new Map([[e, 1]]), first: t, last: t });
      } else {
        p.total++;
        p.emojis.set(e, (p.emojis.get(e) || 0) + 1);
        if (t < p.first) p.first = t;
        if (t > p.last) p.last = t;
        if (!p.handle && handle) p.handle = handle;
        if (!p.name && r.x_display_name) p.name = r.x_display_name as string;
      }
    }
    if (!data || data.length < 1000 || from > 200_000) break;
  }

  const parts = await loadParticipants(supabase, id);
  const roles = roleByHandle(parts.rows);
  const columns = giveawayEmojiChoices([...emojiTotals.keys()]);
  const title = space.title || `Space ${space.space_id}`;
  const started = +new Date(space.started_at);
  const dateLabel = Number.isFinite(started) ? stamp(started, tz) : "";

  const rows: unknown[][] = [
    ["Tapped In Space export"],
    ["Title", title],
    ["Host", host ? `@${host}` : ""],
    ["Date", dateLabel],
    ["Space ID", space.space_id],
    ["Reactions", total],
    ["Reactors", people.size],
    [],
    ["Emoji totals"],
    ["emoji", "count", "share"],
  ];
  for (const e of columns) {
    const n = emojiTotals.get(e) || 0;
    // Official ten are listed even at 0; extras only appear if they were used.
    if (!(SPACE_REACTIONS as readonly string[]).includes(e) && n === 0) continue;
    const pct = total ? (n / total) * 100 : 0;
    rows.push([e, n, `${+pct.toFixed(1)}%`]);
  }
  rows.push(["Total", total, total ? "100%" : "0%"], [], ["People"], ["handle", "display_name", "role", "total", ...columns, "first_reaction", "last_reaction"]);

  // "reactor" = reacted but wasn't in the participant list X showed us
  const roleOf = (h: string | null) => {
    const r = h ? roles.get(h.replace(/^@/, "").toLowerCase()) : undefined;
    return r ? ROLE_LABEL[r].toLowerCase() : "reactor";
  };
  const ranked = [...people.values()].sort((a, b) => b.total - a.total || (a.handle || "").localeCompare(b.handle || ""));
  for (const p of ranked) {
    rows.push([
      p.handle ? `@${p.handle}` : "",
      p.name || (p.handle ? "" : "(unnamed)"),
      roleOf(p.handle),
      p.total,
      ...columns.map((e) => p.emojis.get(e) || 0),
      stamp(p.first, tz),
      stamp(p.last, tz),
    ]);
  }

  // Everyone else we saw in the Space who never reacted (silent listeners, quiet speakers).
  const reactedHandles = new Set([...people.values()].map((p) => p.handle?.toLowerCase()).filter(Boolean) as string[]);
  for (const p of parts.rows) {
    if (p.handle && reactedHandles.has(p.handle.toLowerCase())) continue;
    rows.push([p.handle ? `@${p.handle}` : "", p.display_name || "", ROLE_LABEL[p.role].toLowerCase(), 0, ...columns.map(() => 0), "", ""]);
  }
  if (!parts.available) rows.push([], ["Note", "Participant roles need the space_participants migration; until then everyone here is listed as reactor."]);

  const day = Number.isFinite(started)
    ? new Date(started).toLocaleDateString("en-CA", { timeZone: tz })
    : "undated";
  const name = `tappedin-${slug(title)}-${day}.csv`;
  return new Response("\uFEFF" + toCSV(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
    },
  });
}
