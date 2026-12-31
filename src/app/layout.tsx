import { Toaster } from "@/components/ui/toaster";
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
import { CENTRAL_PATIENT_RECORD_MODULES, isServiceWorkspacePath, modulesForPath } from "@/lib/platform/policy";
import { getCurrentUser } from "@/lib/auth";
import { assertPlatformPolicy, assertServicePolicy } from "@/lib/platform/access";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { PwaInstallProvider } from "@/components/pwa/pwa-install";
import { PwaRuntime } from "@/components/pwa/pwa-runtime";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: "Medic1905 — Nigeria 1st Telemedicine",
  description: "Connect with doctors, hospitals, diagnostic centres and laboratories anywhere nationwide. Get AI-powered health insights.",
  applicationName: "Medic1905",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Medic1905", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon-180.png", sizes: "180x180", type: "image/png" }],
  },
};

/**
 * Captures the browser's install prompt as early as possible so a prompt fired
 * before React hydrates is not lost. It stores only the event on window.
 */
const installPromptCaptureScript = `window.__medicInstallPrompt=null;window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__medicInstallPrompt=e;window.dispatchEvent(new Event("medicinstallprompt"));});`;

/**
 * Medic1905 has a single light theme. Earlier builds let users pick a dark theme and
 * stored that choice in localStorage and on <html>; clear both once so no returning
 * visitor keeps a stale class or preference.
 */
const legacyThemeCleanupScript = `try{document.documentElement.classList.remove("dark","light");localStorage.removeItem("imedics.theme");}catch(e){}`;

export const viewport: Viewport = { colorScheme: "light", themeColor: "#1352A3" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getNavMe();
  const pagePath = (await headers()).get("x-medic-page-path") ?? "";
  const requestedModules = modulesForPath(pagePath);
  let restricted = false;
  if (requestedModules.length || isServiceWorkspacePath(pagePath)) {
    const user = await getCurrentUser();
    if (user) {
      try {
        await assertServicePolicy(user, "VIEW", me?.facility?.id);
        for (const feature of requestedModules) await assertPlatformPolicy(user, "FEATURE", feature, "VIEW", me?.facility?.id);
        if (requestedModules.some((feature) => CENTRAL_PATIENT_RECORD_MODULES.includes(feature as typeof CENTRAL_PATIENT_RECORD_MODULES[number]))) {
          await assertPlatformPolicy(user, "FEATURE", "CENTRAL_PATIENT_RECORD", "VIEW", me?.facility?.id);
        }
      }
      catch (error) {
        if (!(error instanceof Error) || !("status" in error) || error.status !== 403) throw error;
        restricted = true;
      }
    }
  }
  return (
    <ClerkProvider taskUrls={{ 'setup-mfa': '/session-tasks/setup-mfa' }}>
      {/* suppressHydrationWarning: the cleanup script below may remove a legacy class from <html>. */}
      <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
        <body className="min-h-full flex flex-col bg-background text-foreground">
          <Script id="legacy-theme-cleanup" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: legacyThemeCleanupScript }} />
          <Script id="pwa-install-capture" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: installPromptCaptureScript }} />
          <ThemeProvider>
            <MeProvider initialMe={me}>
              <PwaInstallProvider>
              <Navbar><PolicyConsentNotice />{restricted ? <section role="alert" className="mx-auto max-w-2xl rounded-xl border bg-card p-6"><h1 className="text-xl font-semibold">Feature access restricted</h1><p className="mt-3 text-sm text-muted-foreground">This module is unavailable under the current platform policy, role or subscription. Your existing records have not been deleted. Contact your facility administrator for an access review.</p></section> : children}</Navbar>
              <CookiePreferences />
              <Toaster />
              </PwaInstallProvider>
            </MeProvider>
          </ThemeProvider>
          <PwaRuntime />
          <Analytics />
          <SpeedInsights />
        </body>
      </html>
    </ClerkProvider>
  );
}
