"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LocateFixed } from "lucide-react";

/**
 * Requests device location only after an explicit click. If permission is
 * denied or unavailable, the patient keeps manual city/area search — location is
 * never required, never tracked continuously and never stored on the profile.
 */
export function UseMyLocation({ params }: { params: Record<string, string | undefined> }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "locating" | "denied" | "unavailable">("idle");

  const locate = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unavailable");
      return;
    }
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
          if (value && key !== "lat" && key !== "lng" && key !== "page") query.set(key, value);
        }
        query.set("lat", position.coords.latitude.toFixed(5));
        query.set("lng", position.coords.longitude.toFixed(5));
        if (!query.get("radius")) query.set("radius", "25");
        router.push(`/patient/find-care?${query.toString()}`);
        setStatus("idle");
      },
      () => setStatus("denied"),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={locate}
        disabled={status === "locating"}
        className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs font-semibold hover:bg-accent disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <LocateFixed className="h-4 w-4" aria-hidden="true" />
        {status === "locating" ? "Finding your area…" : "Use my location"}
      </button>
      {status === "denied" && (
        <p role="status" className="text-xs text-muted-foreground">
          Location permission was declined. Choose a city or area below instead.
        </p>
      )}
      {status === "unavailable" && (
        <p role="status" className="text-xs text-muted-foreground">
          Location is not available in this browser. Choose a city or area below.
        </p>
      )}
      <span className="text-xs text-muted-foreground">Used only for this search and never saved to your profile.</span>
    </div>
  );
}
