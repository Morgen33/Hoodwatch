import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { getPublicSpace } from "@/lib/public-space";

export const alt = "Space leaderboard on Tapped In";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The preview card X shows when someone posts the leaderboard link.
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await getPublicSpace(slug);
  if (!s) notFound();
  const top = s.leaderboard.slice(0, 5);
  const emojis = s.emojis.slice(0, 6);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#160509", color: "#f8f2ef", padding: 52, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 26 }}>
          <div style={{ display: "flex", fontWeight: 900 }}>Tapped <span style={{ color: "#f2a39a", fontStyle: "italic" }}>In</span></div>
          <div style={{ display: "flex", color: s?.live ? "#f2a39a" : "#c3a9a6" }}>{s?.live ? "● LIVE" : "FINAL RESULTS"}</div>
        </div>
        <div style={{ display: "flex", marginTop: 18, fontSize: 50, fontWeight: 900, lineHeight: 1.05 }}>{(s?.title || "X Space").slice(0, 60)}</div>
        <div style={{ display: "flex", marginTop: 10, fontSize: 24, color: "#c3a9a6", gap: 24 }}>
          <span>{(s?.total ?? 0).toLocaleString()} reactions</span>
          <span>{(s?.unique ?? 0).toLocaleString()} reactors</span>
          {s?.host.handle && <span>hosted by @{s.host.handle}</span>}
        </div>
        <div style={{ display: "flex", gap: 22, marginTop: 20, fontSize: 30 }}>
          {emojis.map((e) => (
            <div key={e.emoji} style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span style={{ fontFamily: '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif' }}>{e.emoji}</span><span style={{ fontSize: 22, color: "#c3a9a6" }}>{e.n.toLocaleString()}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 22, gap: 8 }}>
          {top.map((u, i) => (
            <div key={u.username} style={{ display: "flex", alignItems: "center", background: "#210a10", border: "1px solid #43202a", borderRadius: 12, padding: "8px 18px", fontSize: 26 }}>
              <span style={{ color: "#c3a9a6", width: 50 }}>#{i + 1}</span>
              <span style={{ fontWeight: 800 }}>@{u.username}</span>
              <span style={{ marginLeft: "auto", fontWeight: 800 }}>{u.total.toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
