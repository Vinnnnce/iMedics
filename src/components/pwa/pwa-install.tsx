"use client";

import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import {
  Download, MoreVertical, Share, ShieldCheck, Smartphone, Tablet, Monitor, X,
  ExternalLink, PlusSquare,
} from "lucide-react";
import {
  PLATFORM_LABELS, rememberDismissal, rememberInstalled, shouldShowInstallToast,
  readInstallState, type PwaPlatform,
} from "@/lib/pwa/platform";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __medicInstallPrompt?: BeforeInstallPromptEvent | null;
  }
  interface Navigator {
    standalone?: boolean;
    getInstalledRelatedApps?: () => Promise<Array<{ platform: string }>>;
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  }
}

type IosBrowser = "safari" | "other" | "inapp" | null;

interface Env {
  platform: PwaPlatform;
  iosBrowser: IosBrowser;
  chromium: boolean;
  firefox: boolean;
}

function detectEnv(): Env {
  if (typeof window === "undefined") return { platform: "other", iosBrowser: null, chromium: false, firefox: false };
  const nav = window.navigator;
  const ua = nav.userAgent;
  const isIPhone = /iPhone|iPod/.test(ua);
  // iPadOS 13+ pretends to be a Mac; touch points reveal the truth.
  const isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  const inApp = /FBAN|FBAV|Instagram|Line\/|Twitter|LinkedInApp|MicroMessenger|TikTok|Snapchat|GSA\//.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(ua);
  const iosBrowser: IosBrowser = isIPhone || isIPad ? (inApp ? "inapp" : isSafari ? "safari" : "other") : null;

  let platform: PwaPlatform = "other";
  if (isIPad) platform = "ipados";
  else if (isIPhone) platform = "ios";
  else if (/Android/.test(ua)) platform = "android";
  else if (/Windows/.test(ua)) platform = "windows";

  return {
    platform,
    iosBrowser,
    chromium: /Chrome|Chromium|Edg\//.test(ua) && !iosBrowser,
    firefox: /Firefox/.test(ua) && !iosBrowser,
  };
}

function checkStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.navigator.standalone === true
  );
}

interface PwaInstallContextValue {
  platform: PwaPlatform;
  installed: boolean;
  standalone: boolean;
  online: boolean;
  canPrompt: boolean;
  updateReady: boolean;
  promptInstall: () => Promise<boolean>;
  openGuide: (platform?: PwaPlatform) => void;
  dismissToast: () => void;
  applyUpdate: () => void;
  checkForUpdate: () => Promise<void>;
  setBadge: (count: number) => Promise<void>;
}

const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function usePwaInstall(): PwaInstallContextValue | null {
  return useContext(PwaInstallContext);
}

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

type GuideKey = "windows" | "android" | "ios" | "ipados";

function getGuide(key: GuideKey, env: Env): { title: string; steps: string[]; note?: string } {
  switch (key) {
    case "windows":
      return {
        title: "Install on Windows",
        steps: [
          "Open Medic1905 in Microsoft Edge or Google Chrome.",
          "Select the install icon at the right end of the address bar, or open the menu (⋯) and choose Apps, then Install Medic1905.",
          "Confirm Install. Medic1905 opens in its own window and is added to the Start menu and taskbar.",
        ],
        note: env.firefox
          ? "Firefox on Windows cannot install web apps. Open this page in Edge or Chrome to continue."
          : undefined,
      };
    case "android":
      return {
        title: "Install on Android",
        steps: [
          "Open Medic1905 in Google Chrome (or Samsung Internet).",
          "Tap Install if the prompt appears. Otherwise open the three-dot menu.",
          "Choose Install app or Add to Home screen, then confirm.",
        ],
      };
    case "ios":
      return {
        title: "Install on iPhone",
        steps: [
          "Open Medic1905 in Safari (Chrome and Edge also work on iOS 16.4 or later).",
          "Tap the Share button (square with an arrow) in the bottom toolbar. If you can't see it, tap the ⋯ menu first.",
          "Scroll down and tap Add to Home Screen. Keep Open as Web App switched on if it is shown.",
          "Tap Add. Medic1905 now opens from your Home Screen as a full-screen app.",
        ],
        note:
          env.iosBrowser === "inapp"
            ? "You're in an in-app browser, which cannot install apps. Tap ⋯ or the compass icon and choose Open in Safari."
            : undefined,
      };
    case "ipados":
      return {
        title: "Install on iPad",
        steps: [
          "Open Medic1905 in Safari (Chrome and Edge also work on iPadOS 16.4 or later).",
          "Tap the Share button at the top of the window, next to the address bar.",
          "Tap Add to Home Screen. Keep Open as Web App switched on if it is shown.",
          "Tap Add. Medic1905 opens full screen from your Home Screen.",
        ],
        note:
          env.iosBrowser === "inapp"
            ? "You're in an in-app browser, which cannot install apps. Open this page in Safari first."
            : undefined,
      };
  }
}

function PlatformIcon({ platform, className }: { platform: PwaPlatform; className?: string }) {
  if (platform === "windows") return <Monitor className={className} aria-hidden="true" />;
  if (platform === "ipados") return <Tablet className={className} aria-hidden="true" />;
  return <Smartphone className={className} aria-hidden="true" />;
}

/**
 * Captures the install prompt, shows the install notification and hosts the
 * platform guide. Service worker registration, the update banner and the
 * offline bar live in PwaRuntime; this provider only reads that state. Only a
 * dismissal timestamp and an installed flag are stored locally — never
 * clinical data. Installing never bypasses authentication.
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
  const [env] = useState<Env>(detectEnv);
  const platform = env.platform;
  const [standalone, setStandalone] = useState(checkStandalone);
  const [installed, setInstalled] = useState(checkStandalone);
  const [online, setOnline] = useState(true);
  const [updateReady, setUpdateReady] = useState(false);
  const [toastOpen, setToastOpen] = useState(false);
  const [guide, setGuide] = useState<PwaPlatform | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const requestedTab = guide ?? platform;
  const guideTab: GuideKey = requestedTab === "other" ? "windows" : (requestedTab as GuideKey);
  const guideContent = useMemo(() => getGuide(guideTab, env), [guideTab, env]);

  // Installed state, display mode and app-mode styling hook
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(display-mode: standalone)");
    const sync = () => {
      const s = checkStandalone();
      setStandalone(s);
      root.dataset.appMode = s ? "standalone" : "browser";
      root.dataset.platform = platform;
      if (s) {
        rememberInstalled(window.localStorage);
        setInstalled(true);
      }
    };
    sync();
    mq.addEventListener?.("change", sync);

    // Clear a stale flag after an uninstall (opened in a normal tab).
    if (!checkStandalone() && typeof navigator.getInstalledRelatedApps === "function") {
      navigator.getInstalledRelatedApps().then((apps) => {
        if (apps.length === 0 && !checkStandalone()) setInstalled(false);
      }).catch(() => undefined);
    } else if (!checkStandalone()) {
      queueMicrotask(() => setInstalled(readInstallState(window.localStorage).installed));
    }
    return () => mq.removeEventListener?.("change", sync);
  }, [platform]);

  // Install prompt, appinstalled, toast scheduling, connectivity, update signal
  useEffect(() => {
    const stored = readInstallState(window.localStorage);
    const isStandaloneNow = checkStandalone();

    const capture = (event: Event) => {
      const prompt = event as BeforeInstallPromptEvent;
      prompt.preventDefault?.();
      window.__medicInstallPrompt = prompt;
      setDeferred(prompt);
    };
    // The browser offers installation on every page load: keep the prompt, but don't reopen the notice.
    const onCustom = () => setDeferred(window.__medicInstallPrompt ?? null);
    const onInstalled = () => {
      rememberInstalled(window.localStorage);
      setInstalled(true);
      setToastOpen(false);
      setDeferred(null);
      window.__medicInstallPrompt = null;
    };
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    const onUpdateReady = () => setUpdateReady(true);

    queueMicrotask(() => setOnline(navigator.onLine));
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("medicinstallprompt", onCustom);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener("medic:pwa-update-ready", onUpdateReady);

    const eligible =
      window.location.pathname === showToastOnPath &&
      !isStandaloneNow &&
      env.iosBrowser !== "inapp" &&
      shouldShowInstallToast({ installed: false, dismissedAt: stored.dismissedAt, now: Date.now() });
    const timer = eligible ? window.setTimeout(() => {
      // Counted as seen once shown, so ignoring it does not bring it back on the next refresh.
      rememberDismissal(window.localStorage);
      setToastOpen(true);
    }, delayMs) : undefined;

    return () => {
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("medicinstallprompt", onCustom);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("medic:pwa-update-ready", onUpdateReady);
      if (timer) window.clearTimeout(timer);
    };
  }, [delayMs, showToastOnPath, env.iosBrowser]);

  // Update helpers talk to the worker registered by PwaRuntime.
  const applyUpdate = useCallback(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.getRegistration().then((reg) => {
      reg?.waiting?.postMessage({ type: "SKIP_WAITING" });
    });
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (!("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.update().catch(() => undefined);
  }, []);

  const setBadge = useCallback(async (count: number) => {
    try {
      if (count > 0) await navigator.setAppBadge?.(count);
      else await navigator.clearAppBadge?.();
    } catch {
      /* Badging is optional */
    }
  }, []);

  const promptInstall = useCallback(async () => {
    // iOS/iPadOS and non-Chromium browsers have no prompt API: show the guide.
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
      rememberDismissal(window.localStorage);
      setToastOpen(false);
    } catch {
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
    standalone,
    online,
    canPrompt: Boolean(deferred),
    updateReady,
    promptInstall,
    openGuide,
    dismissToast,
    applyUpdate,
    checkForUpdate,
    setBadge,
  };

  const needsManualInstall = !deferred;
  const installLabel = "Install App";

  return (
    <PwaInstallContext.Provider value={value}>
      {children}

      {toastOpen && !standalone && (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="pwa-toast-title"
          data-testid="pwa-install-toast"
          className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-[60] rounded-2xl border border-border bg-card p-4 shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
        >
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed local PWA icon */}
            <img src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 rounded-xl" />
            <div className="min-w-0 flex-1">
              <h2 id="pwa-toast-title" className="text-base font-semibold">Install Medic1905 App</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Get convenient access to Medic1905 directly from your device.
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
              {needsManualInstall ? <PlusSquare className="h-4 w-4" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
              {installLabel}
            </button>
            <button
              type="button"
              onClick={() => openGuide()}
              className={`inline-flex items-center justify-center rounded-full px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted ${focusRing}`}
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
            className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl sm:p-6"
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
              <h3 className="text-sm font-semibold">{guideContent.title}</h3>
              {guideContent.note && (
                <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-500/15 px-3 py-2 text-xs">
                  <ExternalLink className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {guideContent.note}
                </p>
              )}
              <ol className="mt-3 space-y-3">
                {guideContent.steps.map((step, index) => (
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
                  <Share className="h-4 w-4" aria-hidden="true" /> Look for the Share icon, then Add to Home Screen.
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
