import type { MetadataRoute } from "next";

const SITE = "https://tappedin.fun";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return ["", "/support", "/privacy", "/terms"].map((p) => ({ url: SITE + p, lastModified: now }));
}
