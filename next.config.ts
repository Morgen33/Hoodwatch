import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The embeddable leaderboard is meant to be framed on other sites.
  async headers() {
    return [
      {
        // Everything except the embed can't be framed by other sites (stops click-jacking the dashboard).
        source: "/((?!embed/).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/embed/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
    ];
  },
};

export default nextConfig;
