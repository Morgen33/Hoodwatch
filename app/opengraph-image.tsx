import { ImageResponse } from "next/og";

export const alt = "Tapped In: see who's reacting in your X Spaces";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif';

// The card X and others show when someone shares tappedin.fun.
export default function Image() {
  const rows: [string, string, number][] = [
    ["@ava_onchain", "💜", 142],
    ["@maya.builds", "👏", 118],
    ["@jo_writes", "💯", 96],
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "linear-gradient(135deg, #5a0f18 0%, #160509 70%)", color: "#f8f2ef", padding: 64, fontFamily: "serif" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 640 }}>
          <div style={{ display: "flex", fontSize: 34 }}>
            Tapped <span style={{ color: "#f2a39a", fontStyle: "italic", marginLeft: 10 }}>In</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 54, fontSize: 76, lineHeight: 1.0 }}>
            <span>Find out who&apos;s</span>
            <span style={{ display: "flex" }}>actually <span style={{ color: "#f2a39a", fontStyle: "italic", marginLeft: 18 }}>tapped in.</span></span>
          </div>
          <div style={{ display: "flex", marginTop: 34, fontSize: 28, color: "#c3a9a6", fontFamily: "sans-serif", lineHeight: 1.35 }}>
            Every reaction in your X Spaces, by account. Top supporters, fair giveaways, recaps and sponsor reports.
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: "auto", width: 380, background: "rgba(22,5,9,.8)", border: "1px solid #43202a", borderRadius: 24, padding: 28, alignSelf: "center", fontFamily: "sans-serif" }}>
          <div style={{ display: "flex", fontSize: 30 }}>Top reactors</div>
          {rows.map(([h, e, n], i) => (
            <div key={h} style={{ display: "flex", alignItems: "center", marginTop: 14, background: "#2c0f17", borderRadius: 14, padding: "12px 16px", fontSize: 24 }}>
              <span style={{ color: "#f2a39a", width: 30 }}>{i + 1}</span>
              <span style={{ flex: 1 }}>{h}</span>
              <span style={{ fontFamily: EMOJI_FONT, marginRight: 12 }}>{e}</span>
              <span style={{ fontWeight: 800 }}>{n}</span>
            </div>
          ))}
          <div style={{ display: "flex", marginTop: 16, fontSize: 16, color: "#c3a9a6" }}>Example</div>
        </div>
      </div>
    ),
    size,
  );
}
