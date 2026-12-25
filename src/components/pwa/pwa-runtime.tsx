"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, WifiOff, X } from "lucide-react";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const UPDATE_CHECK_MS = 30 * 60 * 1000;

/** True when a form is marked as holding unsaved work: <form data-dirty="true">. */
function hasUnsavedWork(): boolean {
  return Boolean(document.querySelector('form[data-dirty="true"], [data-unsaved="true"]'));
}

/**
 * Registers the service worker and keeps the app up to date automatically.
 *
 * Registration happens only in production so development is never served stale
 * assets. A new worker installs and waits, then activates automatically at a
 * safe moment: when the app is opened fresh, or when it moves to the
 * background. It never activates while a form is marked data-dirty="true", so
 * unsaved clinical work is not discarded by a surprise refresh. The banner
 * lets the visitor update immediately instead.
 *
 * This component owns service worker registration and updates. Do not register
 * the worker or show a second update banner anywhere else (remove those parts
 * from PwaInstallProvider).
 */
export function PwaRuntime() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);
  const [online, setOnline] = useState(true);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    // The first ever install also fires controllerchange; only reload for updates.
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloading = false;
    const onControllerChange = () => {
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const announce = (worker: ServiceWorker) => {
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
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waiting) return;
    setApplying(true);
    waiting.postMessage({ type: "SKIP_WAITING" });
  }, [waiting]);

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
          className="fixed inset-x-0 top-0 z-[80] flex items-center justify-center gap-2 bg-amber-500 px-3 pb-1.5 pt-[calc(env(safe-area-inset-top)+0.375rem)] text-xs font-semibold text-black"
        >
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" /> You are offline. Clinical information is unavailable until you reconnect.
        </div>
      )}

      {waiting && !dismissed && (
        <div
          role="status"
          aria-live="polite"
          data-testid="pwa-update-banner"
          className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+1rem)] z-[70] mx-auto flex max-w-md items-start gap-3 rounded-xl border border-border bg-card p-3 shadow-xl"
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
