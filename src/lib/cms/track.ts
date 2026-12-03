"use client";

import type { Promotion } from "./promotions";
import { optionalProcessingAllowed } from "@/lib/cookie-consent";

const seen = new Set<string>();

function device(): "desktop" | "tablet" | "mobile" {
  if (typeof window === "undefined") return "desktop";
  if (window.matchMedia("(max-width: 640px)").matches) return "mobile";
  if (window.matchMedia("(max-width: 1024px)").matches) return "tablet";
  return "desktop";
}

/**
 * Record an impression or click for a first-party or partner promotion.
 * House messages have no database row and are not tracked. Nothing about the
 * viewer beyond a coarse device class and the current path is sent.
 */
export function trackPromotion(promotion: Promotion, kind: "IMPRESSION" | "CLICK") {
  if (!promotion.id) return;
  // Aggregate promotion counters are optional analytics: nothing is sent until
  // the visitor has opted in through the cookie preferences panel.
  if (!optionalProcessingAllowed("analytics")) return;
  const key = `${kind}:${promotion.id}`;
  if (kind === "IMPRESSION" && seen.has(key)) return;
  seen.add(key);

  if (typeof window === "undefined") return;
  const payload = JSON.stringify({
    adId: promotion.id,
    kind,
    placement: promotion.slot,
    device: device(),
    path: window.location.pathname,
  });
  try {
    if (kind === "CLICK" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/public/promotions/event", new Blob([payload], { type: "application/json" }));
      return;
    }
  } catch {
    // Fall through to fetch.
  }
  void fetch("/api/public/promotions/event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: true,
  }).catch(() => undefined);
}
