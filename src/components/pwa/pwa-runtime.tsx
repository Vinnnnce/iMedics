"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, WifiOff, X } from "lucide-react";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const UPDATE_CHECK_MS = 30 * 60 * 1000;
const PING_INTERVAL_MS = 30 * 1000;
const PING_TIMEOUT_MS = 5 * 1000;
const APPLY_TIMEOUT_MS = 8 * 1000;
const HEALTH_URL = "/api/health";

/** True when a form is marked as holding unsaved work: <form data-dirty="true">. */
function hasUnsavedWork(): boolean {
  return Boolean(document.querySelector('form[data-dirty="true"], [data-unsaved="true"]'));
}

/**
 * Real reachability check. navigator.onLine only reports whether a network
 * adapter exists, so it is wrong behind VPNs, virtual adapters, captive
 * portals and throttled DevTools. Any HTTP response (even 404) proves the
 * network works; only a network failure or timeout counts as offline.
 */
async function isReachable(): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  try {
    await fetch(`${HEALTH_URL}?t=${Date.now()}`, {
      method: "HEAD",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Registers the service worker and keeps the app up to date automatically.
 *
 * Registration happens only in production so development is never served stale
 * assets. A new worker installs and waits, then activates automatically at a
 * safe moment: when the app is opened fresh, or when it moves to the
 * background. It never activates, and the page never reloads, while a form is
 * marked data-dirty="true", so unsaved clinical work is not discarded by a
 * surprise refresh. The banner lets the visitor update immediately instead.
 *
 * This component owns service worker registration, updates and the offline
 * bar. Do not register the worker or show a second update or offline banner
 * anywhere else (PwaInstallProvider only reads this state).
 */
export function PwaRuntime() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);
  const [online, setOnline] = useState(true);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  // Connectivity: trust a real request, not navigator.onLine.
  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      const ok = await isReachable();
      if (!cancelled) setOnline(ok);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void verify();
    };

    void verify();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void verify();
    }, PING_INTERVAL_MS);
    window.addEventListener("online", verify);
    window.addEventListener("offline", verify);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("online", verify);
      window.removeEventListener("offline", verify);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Service worker registration and update detection.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    // The first ever install also fires controllerchange; only reload for updates.
    let hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    let reloadTimer: number | undefined;

    const reloadWhenSafe = () => {
      if (!hasUnsavedWork()) {
        window.location.reload();
        return;
      }
      // Wait until the visitor saves or discards their work.
      reloadTimer = window.setTimeout(reloadWhenSafe, 2000);
    };

    const onControllerChange = () => {
      if (!hadController) {
        // First takeover after install: later updates must still reload.
        hadController = true;
        return;
      }
      if (reloading) return;
      reloading = true;
      reloadWhenSafe();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const announce = (worker: ServiceWorker) => {
      setDismissed(false);
      setWaiting(worker);
      window.dispatchEvent(new CustomEvent("medic:pwa-update-ready"));
    };

    const track = (registration: ServiceWorkerRegistration, worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) {
          announce(registration.waiting ?? worker);
        }
      });
    };

    const check = () => void registrationRef.current?.update().catch(() => {});
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    let interval: number | undefined;
    let cancelled = false;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;

        if (registration.waiting && navigator.serviceWorker.controller) {
          announce(registration.waiting);
          // Fresh launch with an update already downloaded: apply it now,
          // before the visitor has started any work.
          if (!hasUnsavedWork()) registration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        track(registration, registration.installing);
        registration.addEventListener("updatefound", () => track(registration, registration.installing));

        check();
        interval = window.setInterval(check, UPDATE_CHECK_MS);
      })
      .catch(() => {
        // Registration is an enhancement: the site keeps working without it.
      });

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", check);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", check);
      if (interval) window.clearInterval(interval);
      if (reloadTimer) window.clearTimeout(reloadTimer);
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waiting) return;
    setApplying(true);
    waiting.postMessage({ type: "SKIP_WAITING" });
  }, [waiting]);

  // If the new worker never takes over, let the visitor try again.
  useEffect(() => {
    if (!applying) return;
    const timer = window.setTimeout(() => setApplying(false), APPLY_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [applying]);

  // Apply automatically when the app is backgrounded, unless work is unsaved.
  useEffect(() => {
    if (!waiting) return;
    const onHide = () => {
      if (document.visibilityState === "hidden" && !hasUnsavedWork()) {
        waiting.postMessage({ type: "SKIP_WAITING" });
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [waiting]);

  return (
    <>
      {!online && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-offline-bar"
          className="fixed inset-x-0 top-0 z-[80] flex items-center justify-center gap-2 bg-amber-500 px-3 pb-1.5 pt-[calc(env(safe-area-inset-top)+0.375rem)] text-xs font-semibold text-black"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>You are offline. Clinical information is unavailable until you reconnect.</span>
        </div>
      )}

      {waiting && !dismissed && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-banner"
          className={`fixed inset-x-4 z-[70] mx-auto flex max-w-md items-start gap-3 rounded-xl border border-border bg-card p-3 shadow-xl ${
            online
              ? "top-[calc(env(safe-area-inset-top)+1rem)]"
              : "top-[calc(env(safe-area-inset-top)+3.5rem)]"
          }`}
        >
          <RefreshCw
            className={`mt-0.5 h-4 w-4 shrink-0 ${applying ? "motion-safe:animate-spin" : ""}`}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold">A new version of Medic1905 is available.</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              It installs automatically when you leave the app. Save any open work to update now.
            </p>
            <button
              type="button"
              onClick={applyUpdate}
              disabled={applying}
              className={`mt-2 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-60 ${focusRing}`}
            >
              {applying ? "Updating…" : "Update now"}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss update notification"
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted ${focusRing}`}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
