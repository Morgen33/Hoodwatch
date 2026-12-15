import type { MetadataRoute } from "next";

const SITE = "https://tappedin.fun";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/privacy", "/terms", "/support"], disallow: ["/api/", "/dashboard", "/auth/", "/s/", "/c/", "/embed/"] }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
