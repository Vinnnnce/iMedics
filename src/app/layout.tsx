import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { ClerkProvider } from "@clerk/nextjs";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./experience.css";
import { Navbar } from "@/components/layout/navbar";
import { ThemeProvider } from "@/components/theme-provider";
import { siteUrl } from "@/lib/site-url";
import { MeProvider } from "@/lib/use-me";
import { getNavMe } from "@/lib/me";
import { CookiePreferences } from "@/components/legal/cookie-preferences";
import { PolicyConsentNotice } from "@/components/legal/policy-consent-notice";
import { headers } from "next/headers";
import { isServiceWorkspacePath, moduleForPath } from "@/lib/platform/policy";
import { getCurrentUser } from "@/lib/auth";
import { assertPlatformPolicy, assertServicePolicy } from "@/lib/platform/access";
import { SpeedInsights } from "@vercel/speed-insights/next";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "Medic1905 — Nigeria 1st Telemedicine",
  description: "Connect with doctors, hospitals, diagnostic centres and laboratories anywhere nationwide. Get AI-powered health insights.",
};

/**
 * Medic1905 has a single light theme. Earlier builds let users pick a dark theme and
 * stored that choice in localStorage and on <html>; clear both once so no returning
 * visitor keeps a stale class or preference.
 */
const legacyThemeCleanupScript = `try{document.documentElement.classList.remove("dark","light");localStorage.removeItem("imedics.theme");}catch(e){}`;

export const viewport: Viewport = { colorScheme: "light" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getNavMe();
  const pagePath = (await headers()).get("x-medic-page-path") ?? "";
  const requestedModule = moduleForPath(pagePath);
  let restricted = false;
  if (requestedModule || isServiceWorkspacePath(pagePath)) {
    const user = await getCurrentUser();
    if (user) {
      try {
        await assertServicePolicy(user, "VIEW", me?.facility?.id);
        if (requestedModule) await assertPlatformPolicy(user, "FEATURE", requestedModule, "VIEW", me?.facility?.id);
      }
      catch (error) {
        if (!(error instanceof Error) || !("status" in error) || error.status !== 403) throw error;
        restricted = true;
      }
    }
  }
  return (
    <ClerkProvider>
      {/* suppressHydrationWarning: the cleanup script below may remove a legacy class from <html>. */}
      <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
        <body className="min-h-full flex flex-col bg-background text-foreground">
          <Script id="legacy-theme-cleanup" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: legacyThemeCleanupScript }} />
          <ThemeProvider>
            <MeProvider initialMe={me}>
              <Navbar><PolicyConsentNotice />{restricted ? <section role="alert" className="mx-auto max-w-2xl rounded-xl border bg-card p-6"><h1 className="text-xl font-semibold">Feature access restricted</h1><p className="mt-3 text-sm text-muted-foreground">This module is unavailable under the current platform policy, role or subscription. Your existing records have not been deleted. Contact your facility administrator for an access review.</p></section> : children}</Navbar>
              <CookiePreferences />
            </MeProvider>
          </ThemeProvider>
          <Analytics />
          <SpeedInsights />
        </body>
      </html>
    </ClerkProvider>
  );
}
