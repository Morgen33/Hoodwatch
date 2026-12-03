import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The embeddable leaderboard is meant to be framed on other sites.
  async headers() {
    return [
      {
        source: "/embed/:path*",
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
    ];
  },
};

export default nextConfig;
