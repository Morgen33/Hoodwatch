import type { MetadataRoute } from "next";

const SITE = "https://tappedin.fun";

// /s/ and /c/ are links hosts chose to share publicly. They stay crawlable so X and other link-preview bots (which honor robots.txt) can build the preview card.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/privacy", "/terms", "/support"], disallow: ["/api/", "/dashboard", "/auth/", "/embed/"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
