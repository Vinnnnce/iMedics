import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

/** Public, non-personal pages only (all are listed as public in the auth proxy). */
const PUBLIC_PATHS = [
  "/", "/about", "/team", "/contact", "/pricing", "/help", "/doctors", "/hospitals", "/laboratories",
  "/diagnostic-centres", "/pharmacies", "/emergency", "/news", "/legal/privacy", "/legal/terms", "/legal/cookies",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return PUBLIC_PATHS.map((path) => ({ url: `${base}${path === "/" ? "" : path}`, changeFrequency: path === "/" ? "weekly" : "monthly", priority: path === "/" ? 1 : 0.6 }));
}
