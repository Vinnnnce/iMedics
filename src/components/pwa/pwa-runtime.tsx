"use client";

import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Registers the service worker and manages updates.
 *
 * Registration happens only in production so development is never served stale
 * assets. A new worker waits until the visitor chooses to update; the page then
 * reloads once the new worker controls it. Clinical forms are never reloaded
 * automatically, because an unexpected refresh could discard unsaved work.
 */
export function PwaRuntime() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const watch = (registration: ServiceWorkerRegistration) => {
      if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            setWaiting(registration.waiting ?? installing);
          }
        });
      });
    };

    let interval: number | undefined;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => {
        watch(registration);
        // Look for a new deployment periodically; the update itself is opt-in.
        interval = window.setInterval(() => void registration.update().catch(() => {}), 60 * 60 * 1000);
      })
      .catch(() => {
        // Registration is an enhancement: the site keeps working without it.
      });

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      if (interval) window.clearInterval(interval);
    };
  }, []);

  const applyUpdate = () => {
    if (!waiting) return;
    setApplying(true);
    waiting.postMessage({ type: "SKIP_WAITING" });
  };

  if (!waiting || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="pwa-update-banner"
      className="fixed inset-x-4 top-4 z-[70] mx-auto flex max-w-md items-start gap-3 rounded-xl border border-border bg-card p-3 shadow-xl"
    >
      <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">A new version of Medic1905 is available.</p>
        <p className="mt-0.5 text-xs text-muted-foreground">Save any open work, then update to continue.</p>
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
  );
}
