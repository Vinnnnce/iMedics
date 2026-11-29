/** Canonical public origin, used for sitemap, robots and canonical URLs. */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  return (configured && /^https?:\/\//.test(configured) ? configured : "https://medic1905.vercel.app").replace(/\/+$/, "");
}
