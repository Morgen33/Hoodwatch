import { ImageResponse } from "next/og";
import { getUser } from "@/lib/supabase/server";
import { CARDS, SIZES, fmtDuration, loadRecap, zoneClock, type Card, type Size } from "@/lib/recap";
import { apiLocked } from "@/lib/billing/api";

const BG = "#160509";
const PANEL = "#210a10";
const LINE = "#43202a";
const TEXT = "#f8f2ef";
const MUTED = "#c3a9a6";
const ACCENT = "#f2a39a";
const BAR = "#a3213a";
const nf = (n: number) => n.toLocaleString("en-US");

// Shareable recap cards for a Space (top reactors, stats, peak moment, emoji mix). Only the host can generate them.
export async function GET(req: Request, ctx: RouteContext<"/api/recap/[id]">) {
  const { id } = await ctx.params;
  const locked = await apiLocked("recap");
  if (locked) return locked;
  const url = new URL(req.url);
  const card = (CARDS as readonly string[]).includes(url.searchParams.get("card") ?? "") ? (url.searchParams.get("card") as Card) : "top";
  const sizeParam = url.searchParams.get("size") ?? "";
  // no size given keeps the original 1200×900 card
  const size: Size = sizeParam in SIZES ? (sizeParam as Size) : url.searchParams.has("card") ? "landscape" : "classic";
  const tz = url.searchParams.get("tz");
  const r = await loadRecap(id, card === "peak");
  if (!r) return new Response("Not found", { status: 404 });
  const [width, height] = SIZES[size];
  const square = size === "square";
  const { space, s } = r;
  let host = r.host;
  if (card === "share") {
    const { supabase } = await getUser();
    const { data } = await supabase.rpc("space_analytics", { p_space: id });
    const h = (data as { host?: { handle?: string | null } } | null)?.host?.handle;
    if (h) host = h;
  }
  const date = new Date(space.started_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: tz || "UTC" });
  const title = space.title || "Space recap";
  const titleSize = title.length > 60 ? 40 : title.length > 34 ? 46 : 54;

  const header = (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <div style={{ display: "flex", fontSize: 30, fontWeight: 900 }}>
        Tapped <span style={{ color: ACCENT, fontStyle: "italic", marginLeft: 8 }}>In</span>
      </div>
      <div style={{ display: "flex", fontSize: 22, color: MUTED }}>{date}</div>
    </div>
  );
  const titleEl = (
    <div style={{ display: "flex", marginTop: 22, fontSize: titleSize, fontWeight: 900, lineHeight: 1.05, maxWidth: width - 140 }}>{title}</div>
  );
  const footer = (
    <div style={{ display: "flex", marginTop: "auto", fontSize: 22, color: MUTED, justifyContent: "space-between" }}>
      <span>Hosted by @{host ?? "host"}</span>
      <span>tappedin</span>
    </div>
  );
  const kicker = (t: string) => (
    <div style={{ display: "flex", marginTop: 26, fontSize: 22, color: ACCENT, fontWeight: 700, letterSpacing: 1 }}>{t}</div>
  );

  let body: React.ReactNode;
  if (card === "top") {
    const top = s.leaderboard.slice(0, square ? 10 : size === "classic" ? 8 : 6);
    const colW = Math.floor((width - 112 - 12) / 2);
    body = (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", marginTop: 10, fontSize: 24, color: MUTED, gap: 28 }}>
          <span>{nf(s.total)} reactions</span>
          <span>{nf(s.unique)} reactors</span>
          {space.peak_listeners > 0 && <span>{nf(space.peak_listeners)} peak listeners</span>}
        </div>
        {kicker("TOP REACTORS — thank you 🙏")}
        <div style={{ display: "flex", flexWrap: "wrap", marginTop: 14, gap: 12 }}>
          {top.map((u, i) => (
            <div key={u.username} style={{ display: "flex", alignItems: "center", width: colW, background: PANEL, border: `1px solid ${LINE}`, borderRadius: 14, padding: "12px 18px", fontSize: 26 }}>
              <span style={{ color: i < 3 ? ACCENT : MUTED, width: 44, fontWeight: 800 }}>#{i + 1}</span>
              <span style={{ fontWeight: 800 }}>@{u.username}</span>
              <span style={{ marginLeft: "auto", fontWeight: 800 }}>{nf(u.total)}</span>
            </div>
          ))}
          {!top.length && <div style={{ display: "flex", fontSize: 26, color: MUTED }}>No reactions yet</div>}
        </div>
      </div>
    );
  } else if (card === "stats") {
    const tiles: [string, string][] = [
      ["Reactions", nf(s.total)],
      ["Reactors", nf(s.unique)],
      ...(space.peak_listeners > 0 ? [["Peak listeners", nf(space.peak_listeners)] as [string, string]] : []),
      ...(fmtDuration(r.minutes) ? [["Length", fmtDuration(r.minutes)!] as [string, string]] : []),
    ];
    const tileW = square ? Math.floor((width - 112 - 16) / 2) : Math.floor((width - 112 - 16 * (tiles.length - 1)) / tiles.length);
    body = (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker("BY THE NUMBERS")}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 16 }}>
          {tiles.map(([l, v]) => (
            <div key={l} style={{ display: "flex", flexDirection: "column", width: tileW, background: PANEL, border: `1px solid ${LINE}`, borderRadius: 18, padding: "22px 24px" }}>
              <span style={{ fontSize: 20, color: MUTED, textTransform: "uppercase", letterSpacing: 1 }}>{l}</span>
              <span style={{ fontSize: square ? 72 : 60, fontWeight: 900, marginTop: 6 }}>{v}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 26, marginTop: 28, fontSize: 40, alignItems: "center" }}>
          {s.emojis.slice(0, square ? 5 : 6).map((e) => (
            <div key={e.emoji} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span>{e.emoji}</span>
              <span style={{ fontSize: 24, color: MUTED, fontWeight: 700 }}>{nf(e.n)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (card === "peak") {
    const p = r.peaks[0];
    const b = p ? r.buckets.find((x) => x.t === p.t) : null;
    const bars = r.buckets;
    const chartW = width - 112;
    const chartH = square ? 330 : 140;
    const max = Math.max(1, ...bars.map((x) => x.n));
    const bw = bars.length ? chartW / bars.length : chartW;
    const per = r.bucketSecs >= 120 ? `${Math.round(r.bucketSecs / 60)} minutes` : "minute";
    body = p && b ? (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker("THE MOMENT THE ROOM LIT UP")}
        <div style={{ display: "flex", alignItems: "center", gap: 32, marginTop: 10 }}>
          <span style={{ fontSize: square ? 84 : 68, fontWeight: 900, whiteSpace: "nowrap" }}>{zoneClock(p.t, tz)}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
            <span style={{ fontSize: 26, color: MUTED }}>
              {nf(p.n)} reactions in one {per}{p.lift && p.lift >= 1.5 ? ` · ${p.lift}× a typical ${per}` : ""}
            </span>
            <div style={{ display: "flex", gap: 18, fontSize: 30, alignItems: "center" }}>
              {(b.emojis ?? []).slice(0, 4).map((e) => (
                <div key={e.emoji} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span>{e.emoji}</span>
                  <span style={{ fontSize: 20, color: MUTED, fontWeight: 700 }}>{nf(e.n)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        {(b.people ?? []).length > 0 && (
          <div style={{ display: "flex", fontSize: 22, color: MUTED, marginTop: 6 }}>Led by {(b.people ?? []).slice(0, 3).map((x) => "@" + x.user).join(", ")}</div>
        )}
        <div style={{ display: "flex", alignItems: "flex-end", height: chartH, marginTop: 24, borderBottom: `2px solid ${LINE}` }}>
          {bars.map((x) => (
            <div key={x.t} style={{ display: "flex", width: bw, height: Math.max(x.n ? 3 : 0, (x.n / max) * chartH), paddingLeft: bw > 4 ? 1 : 0, paddingRight: bw > 4 ? 1 : 0 }}>
              <div style={{ display: "flex", width: "100%", height: "100%", background: x.t === p.t ? ACCENT : BAR, borderRadius: 3 }} />
            </div>
          ))}
        </div>
      </div>
    ) : (
      <div style={{ display: "flex", marginTop: 30, fontSize: 30, color: MUTED }}>No reactions yet</div>
    );
  } else if (card === "share") {
    const list = s.emojis.slice(0, 10);
    const max = Math.max(1, list[0]?.n ?? 1);
    const top = s.leaderboard.slice(0, 5);
    const col = (label: string, child: React.ReactNode) => (
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", fontSize: 18, color: ACCENT, fontWeight: 700, letterSpacing: 1, marginBottom: 10 }}>{label}</div>
        {child}
      </div>
    );
    body = (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", marginTop: 10, fontSize: 22, color: MUTED, gap: 24 }}>
          <span>{nf(s.total)} reactions</span>
          <span>{nf(s.unique)} reactors</span>
          {space.peak_listeners > 0 && <span>{nf(space.peak_listeners)} peak listeners</span>}
        </div>
        <div style={{ display: "flex", gap: 28, marginTop: 22, flexDirection: square ? "column" : "row" }}>
          {col("EMOJI BREAKDOWN", (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {list.map((e) => (
                <div key={e.emoji} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ fontSize: 28, width: 36 }}>{e.emoji}</span>
                  <div style={{ display: "flex", flex: 1, height: 16, background: PANEL, borderRadius: 8 }}>
                    <div style={{ display: "flex", width: `${Math.max(3, (e.n / max) * 100)}%`, height: "100%", background: ACCENT, borderRadius: 8 }} />
                  </div>
                  <span style={{ fontSize: 22, fontWeight: 800, width: 64, justifyContent: "flex-end" }}>{nf(e.n)}</span>
                </div>
              ))}
              {!list.length && <div style={{ display: "flex", fontSize: 22, color: MUTED }}>No reactions yet</div>}
            </div>
          ))}
          {col("TOP 5 REACTORS", (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {top.map((u, i) => (
                <div key={u.username} style={{ display: "flex", alignItems: "center", background: PANEL, border: `1px solid ${LINE}`, borderRadius: 12, padding: "8px 14px", fontSize: 22 }}>
                  <span style={{ color: i < 3 ? ACCENT : MUTED, width: 36, fontWeight: 800 }}>#{i + 1}</span>
                  <span style={{ fontWeight: 800 }}>@{u.username}</span>
                  <span style={{ marginLeft: "auto", fontWeight: 800 }}>{nf(u.total)}</span>
                </div>
              ))}
              {!top.length && <div style={{ display: "flex", fontSize: 22, color: MUTED }}>No reactions yet</div>}
            </div>
          ))}
        </div>
      </div>
    );
  } else {
    const list = s.emojis.slice(0, square ? 7 : 5);
    const max = Math.max(1, list[0]?.n ?? 1);
    const total = Math.max(1, s.total);
    body = (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker("HOW THE ROOM REACTED")}
        <div style={{ display: "flex", flexDirection: "column", gap: square ? 18 : 12, marginTop: 18 }}>
          {list.map((e) => (
            <div key={e.emoji} style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <span style={{ fontSize: 44, width: 60 }}>{e.emoji}</span>
              <div style={{ display: "flex", flex: 1, height: 26, background: PANEL, borderRadius: 13 }}>
                <div style={{ display: "flex", width: `${Math.max(3, (e.n / max) * 100)}%`, height: "100%", background: ACCENT, borderRadius: 13 }} />
              </div>
              <span style={{ fontSize: 28, fontWeight: 800, width: 120, textAlign: "right", justifyContent: "flex-end" }}>{nf(e.n)}</span>
              <span style={{ fontSize: 22, color: MUTED, width: 70, justifyContent: "flex-end" }}>{Math.round((e.n / total) * 100)}%</span>
            </div>
          ))}
          {!list.length && <div style={{ display: "flex", fontSize: 30, color: MUTED }}>No reactions yet</div>}
        </div>
      </div>
    );
  }

  const res = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: TEXT, padding: 56, fontFamily: "sans-serif" }}>
        {header}
        {titleEl}
        {body}
        {footer}
      </div>
    ),
    { width, height },
  );
  if (url.searchParams.get("download")) {
    const slug = (space.title || space.space_id).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "space";
    res.headers.set("Content-Disposition", `attachment; filename="tappedin-${slug}-${card}-${size}.png"`);
  }
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
