"use client";

import { Download, Monitor, Smartphone, Tablet } from "lucide-react";
import { usePwaInstall } from "@/components/pwa/pwa-install";
import type { PwaPlatform } from "@/lib/pwa/platform";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const PLATFORM_ACTIONS: { label: string; platform: PwaPlatform; icon: typeof Monitor }[] = [
  { label: "Windows App", platform: "windows", icon: Monitor },
  { label: "iPhone App", platform: "ios", icon: Smartphone },
  { label: "iPad App", platform: "ipados", icon: Tablet },
  { label: "Android App", platform: "android", icon: Smartphone },
];

/**
 * Footer installation entry points. Each option starts the real browser install
 * flow when the browser exposes it, otherwise it opens written instructions for
 * that platform. Nothing links to an APK, EXE, IPA or store listing, because
 * none exists — the PWA installs directly from the browser.
 */
export function DownloadAppSection() {
  const install = usePwaInstall();

  const activate = (platform: PwaPlatform) => {
    if (!install) return;
    if (platform === "ios" || platform === "ipados") install.openGuide(platform);
    else void install.promptInstall();
  };

  return (
    <section aria-labelledby="download-app-heading" data-testid="download-app-section" className="mt-12 rounded-2xl border border-border bg-muted/40 p-6 lg:p-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <h2 id="download-app-heading" className="text-sm font-bold uppercase tracking-wider">
            DOWNLOAD MEDIC1905 APP
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Install Medic1905 on your device for convenient access to healthcare services, consultations and your
            authorised medical information.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:shrink-0">
          {PLATFORM_ACTIONS.map(({ label, platform, icon: Icon }) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => activate(platform)}
                className={`flex w-full items-center justify-center gap-2 rounded-full border border-border bg-background px-3 py-2.5 text-xs font-semibold transition-colors hover:bg-accent ${focusRing}`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 inline-flex items-center gap-2 text-xs text-muted-foreground">
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Installs from your browser. No app store or download file required.
      </p>
    </section>
  );
}
