"use client";

import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";
import { Download, MoreVertical, Share, ShieldCheck, Smartphone, Tablet, Monitor, X } from "lucide-react";
import {
  detectPlatform, isStandalone, PLATFORM_LABELS, readInstallState, rememberDismissal,
  rememberInstalled, shouldShowInstallToast, type PwaPlatform,
} from "@/lib/pwa/platform";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __medicInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

interface PwaInstallContextValue {
  platform: PwaPlatform;
  installed: boolean;
  canPrompt: boolean;
  promptInstall: () => Promise<boolean>;
  openGuide: (platform?: PwaPlatform) => void;
  dismissToast: () => void;
}

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function usePwaInstall(): PwaInstallContextValue | null {
  return useContext(PwaInstallContext);
}

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const GUIDE_STEPS: Record<"windows" | "android" | "ios" | "ipados", { title: string; steps: string[] }> = {
  windows: {
    title: "Install on Windows",
    steps: [
      "Open Medic1905 in Microsoft Edge or Google Chrome.",
      "Select the install icon in the address bar, or open the browser menu and choose Apps, then Install this site as an app.",
      "Confirm Install. Medic1905 opens in its own window and is added to the Start menu.",
    ],
  },
  android: {
    title: "Install on Android",
    steps: [
      "Open Medic1905 in Google Chrome.",
      "If the install prompt appears, tap Install. Otherwise open the three-dot menu.",
      "Choose Add to Home screen or Install app, then confirm.",
    ],
  },
  ios: {
    title: "Install on iPhone",
    steps: [
      "Open Medic1905 in Safari.",
      "Tap the Share button in the Safari toolbar.",
      "Scroll down and tap Add to Home Screen.",
      "Confirm by tapping Add. Medic1905 opens from your Home Screen in its own window.",
    ],
  },
  ipados: {
    title: "Install on iPad",
    steps: [
      "Open Medic1905 in Safari.",
      "Tap the Share button in the toolbar.",
      "Tap Add to Home Screen.",
      "Confirm by tapping Add. Medic1905 opens full screen from your Home Screen.",
    ],
  },
};

/** Platform icon used in the guide tabs. */
function PlatformIcon({ platform, className }: { platform: PwaPlatform; className?: string }) {
  if (platform === "windows") return <Monitor className={className} aria-hidden="true" />;
  if (platform === "ipados") return <Tablet className={className} aria-hidden="true" />;
  return <Smartphone className={className} aria-hidden="true" />;
}

/**
 * Captures the browser install prompt, shows the first-visit installation
 * notification and hosts the platform installation guide. It only stores a
 * dismissal timestamp and an installed flag in localStorage — never clinical
 * data. The provider never bypasses authentication: installation only changes
 * how the existing app is launched.
 */
export function PwaInstallProvider({
  children,
  delayMs = 6000,
  showToastOnPath = "/",
}: {
  children: ReactNode;
  delayMs?: number;
  showToastOnPath?: string;
}) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window === "undefined" ? null : window.__medicInstallPrompt ?? null,
  );
  // Detection reads browser-only APIs; it runs lazily on the client and never
  // affects server-rendered markup, because the toast and guide start closed.
  const [platform] = useState<PwaPlatform>(() => {
    if (typeof window === "undefined") return "other";
    const nav = window.navigator;
    return detectPlatform({ userAgent: nav.userAgent, platform: nav.platform, maxTouchPoints: nav.maxTouchPoints });
  });
  const [installed, setInstalled] = useState(() => {
    if (typeof window === "undefined") return false;
    const nav = window.navigator;
    const standalone = isStandalone(
      window.matchMedia("(display-mode: standalone)").matches,
      Boolean((nav as Navigator & { standalone?: boolean }).standalone),
    );
    return standalone || readInstallState(window.localStorage).installed;
  });
  const [toastOpen, setToastOpen] = useState(false);
  const [guide, setGuide] = useState<PwaPlatform | null>(null);
  const requestedTab = guide ?? platform;
  const guideTab = requestedTab === "other" ? "windows" : requestedTab;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const nav = window.navigator;
    const standalone = isStandalone(
      window.matchMedia("(display-mode: standalone)").matches,
      Boolean((nav as Navigator & { standalone?: boolean }).standalone),
    );
    const stored = readInstallState(window.localStorage);
    // Mark an already-installed launch so the toast never returns.
    if (standalone) rememberInstalled(window.localStorage);

    const capture = (event: Event) => {
      const prompt = event as BeforeInstallPromptEvent;
      prompt.preventDefault?.();
      window.__medicInstallPrompt = prompt;
      setDeferred(prompt);
    };
    const onCustom = () => {
      };
    const onInstalled = () => {
      rememberInstalled(window.localStorage);
      setInstalled(true);
      setToastOpen(false);
      setDeferred(null);
      window.__medicInstallPrompt = null;
    };

    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("medicinstallprompt", onCustom);
    window.addEventListener("appinstalled", onInstalled);

    const eligible =
      window.location.pathname === showToastOnPath &&
      !standalone &&
      !stored.installed &&
      shouldShowInstallToast({ installed: false, dismissedAt: stored.dismissedAt, now: Date.now() });
    const timer = eligible ? window.setTimeout(() => setToastOpen(true), delayMs) : undefined;

    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("medicinstallprompt", onCustom);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, [delayMs, showToastOnPath]);

  const promptInstall = useCallback(async () => {
    if (!deferred) {
      setGuide(platform);
      setToastOpen(false);
      return false;
    }
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      setDeferred(null);
      window.__medicInstallPrompt = null;
      if (choice.outcome === "accepted") {
        rememberInstalled(window.localStorage);
        setInstalled(true);
        setToastOpen(false);
        return true;
      }
    } catch {
      // The prompt can only be used once; fall back to written instructions.
      setDeferred(null);
      setGuide(platform);
      setToastOpen(false);
    }
    return false;
  }, [deferred, platform]);

  const openGuide = useCallback((target?: PwaPlatform) => {
    setGuide(target ?? platform);
    setToastOpen(false);
  }, [platform]);

  const dismissToast = useCallback(() => {
    rememberDismissal(window.localStorage);
    setToastOpen(false);
  }, []);

  useEffect(() => {
    if (!guide) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGuide(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guide]);

  const value: PwaInstallContextValue = {
    platform,
    installed,
    canPrompt: Boolean(deferred),
    promptInstall,
    openGuide,
    dismissToast,
  };

  return (
    <PwaInstallContext.Provider value={value}>
      {children}

      {toastOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="pwa-toast-title"
          data-testid="pwa-install-toast"
          className="fixed inset-x-4 bottom-20 z-[60] rounded-2xl border border-border bg-card p-4 shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
        >
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed local PWA icon */}
            <img src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 rounded-xl" />
            <div className="min-w-0 flex-1">
              <h2 id="pwa-toast-title" className="text-base font-semibold">Install Medic1905 App</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Get convenient access to Medic1905 directly from your device. Install our application for a faster,
                app-like healthcare experience.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss installation notification"
              className={`-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted ${focusRing}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void promptInstall()}
              data-testid="pwa-install-now"
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 ${focusRing}`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Install App
            </button>
            <button
              type="button"
              onClick={() => openGuide(platform)}
              className={`inline-flex items-center justify-center rounded-full border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted ${focusRing}`}
            >
              Learn How
            </button>
            <button
              type="button"
              onClick={dismissToast}
              className={`inline-flex items-center justify-center rounded-full px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted ${focusRing}`}
            >
              Not Now
            </button>
          </div>
        </section>
      )}

      {guide && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <button type="button" aria-label="Close installation guide" onClick={() => setGuide(null)} className="absolute inset-0 cursor-default" tabIndex={-1} />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            data-testid="pwa-install-guide"
            className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="pwa-guide-title" className="text-lg font-bold">Install Medic1905</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  No app store needed. Choose your device for the correct steps.
                </p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setGuide(null)}
                aria-label="Close installation guide"
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-muted ${focusRing}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div role="tablist" aria-label="Device" className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
              {(["windows", "ios", "ipados", "android"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={guideTab === option}
                  onClick={() => setGuide(option)}
                  className={`flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold ${guideTab === option ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"} ${focusRing}`}
                >
                  <PlatformIcon platform={option} className="h-4 w-4" />
                  {PLATFORM_LABELS[option]}
                </button>
              ))}
            </div>

            <div className="mt-4">
              <h3 className="text-sm font-semibold">{GUIDE_STEPS[guideTab as keyof typeof GUIDE_STEPS]?.title ?? "Install Medic1905"}</h3>
              <ol className="mt-3 space-y-3">
                {(GUIDE_STEPS[guideTab as keyof typeof GUIDE_STEPS]?.steps ?? GUIDE_STEPS.windows.steps).map((step, index) => (
                  <li key={step} className="flex gap-3 text-sm leading-relaxed">
                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              {(guideTab === "ios" || guideTab === "ipados") && (
                <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                  <Share className="h-4 w-4" aria-hidden="true" /> Use the Share button in Safari.
                </p>
              )}
              {guideTab === "android" && (
                <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                  <MoreVertical className="h-4 w-4" aria-hidden="true" /> The menu is in the top-right of Chrome.
                </p>
              )}
            </div>

            <p className="mt-4 flex items-start gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Installing does not change your account, role or permissions. Sign-in is still required for clinical information.
            </p>
          </section>
        </div>
      )}
    </PwaInstallContext.Provider>
  );
}
