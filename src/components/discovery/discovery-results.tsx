"use client";

import { useState } from "react";
import Link from "next/link";
import { BadgeCheck, Building2, FlaskConical, MapPin, Pill, ScanLine, Star, Stethoscope, List, Map as MapIcon } from "lucide-react";
import { formatMoney } from "@/lib/money";
import type { DiscoveryResult, ProviderType } from "@/lib/discovery/search";

const TYPE_ICON: Record<ProviderType, typeof Stethoscope> = {
  DOCTOR: Stethoscope,
  HOSPITAL: Building2,
  LABORATORY: FlaskConical,
  DIAGNOSTIC_CENTRE: ScanLine,
  PHARMACY: Pill,
};

const TYPE_LABEL: Record<ProviderType, string> = {
  DOCTOR: "Doctor",
  HOSPITAL: "Hospital",
  LABORATORY: "Laboratory",
  DIAGNOSTIC_CENTRE: "Diagnostic centre",
  PHARMACY: "Pharmacy",
};

/** Schematic map: relative provider positions from published coordinates. */
function ProviderMap({ results }: { results: DiscoveryResult[] }) {
  const points = results.filter(
    (result) => result.latitude !== null && result.longitude !== null,
  ) as (DiscoveryResult & { latitude: number; longitude: number })[];
  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-muted/40 p-6 text-sm text-muted-foreground">
        Map view needs published provider coordinates. Choose a city or use your current location and try again. The
        list view still shows every matching provider.
      </div>
    );
  }
  const lats = points.map((point) => point.latitude);
  const lngs = points.map((point) => point.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latRange = maxLat - minLat || 1;
  const lngRange = maxLng - minLng || 1;
  const position = (point: { latitude: number; longitude: number }) => ({
    left: 8 + ((point.longitude - minLng) / lngRange) * 84,
    top: 8 + (1 - (point.latitude - minLat) / latRange) * 84,
  });

  return (
    <div className="space-y-3">
      <div className="relative h-80 overflow-hidden rounded-xl border border-border bg-[radial-gradient(circle_at_center,var(--color-muted)_1px,transparent_1px)] [background-size:24px_24px]">
        <p className="absolute left-3 top-3 rounded-full bg-background/90 px-2 py-1 text-[11px] font-medium text-muted-foreground">
          Approximate provider positions
        </p>
        {points.map((point, index) => {
          const { left, top } = position(point);
          return (
            <a
              key={`${point.type}-${point.id}`}
              href={`#provider-${point.id}`}
              style={{ left: `${left}%`, top: `${top}%` }}
              className="absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-xs font-semibold shadow-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-label={`${index + 1}. ${point.name}, ${point.distanceLabel ?? "distance unknown"}`}
              title={`${index + 1}. ${point.name}`}
            >
              {index + 1}
            </a>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Provider positions are schematic and based only on published provider coordinates. Your location and any
        patient address are never shown.
      </p>
    </div>
  );
}

function ProviderCard({ provider }: { provider: DiscoveryResult }) {
  const Icon = TYPE_ICON[provider.type];
  return (
    <article id={`provider-${provider.id}`} className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
          {provider.type === "DOCTOR" && provider.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={provider.avatarUrl} alt={`${provider.name} profile image`} className="h-full w-full rounded-lg object-cover" />
          ) : (
            <Icon className="h-5 w-5" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{provider.name}</h3>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {TYPE_LABEL[provider.type]}
            </span>
            {provider.verified && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified
              </span>
            )}
          </div>
          {provider.subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{provider.subtitle}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {[provider.city, provider.state, provider.country].filter(Boolean).join(", ") || "Location not published"}
            </span>
            {provider.distanceLabel && <span>{provider.distanceLabel}</span>}
            {provider.ratingCount > 0 && (
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                {provider.rating.toFixed(1)} ({provider.ratingCount})
              </span>
            )}
            {provider.fee !== null && provider.currency && (
              <span>{formatMoney(provider.fee, provider.currency)} consultation</span>
            )}
          </p>

          {provider.reasons.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={`Why ${provider.name} is recommended`}>
              {provider.reasons.slice(0, 4).map((reason) => (
                <li key={reason} className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{reason}</li>
              ))}
            </ul>
          )}

          {provider.languages.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Consultation languages:</span>{" "}
              {provider.languages.slice(0, 4).map((language) => `${language.name}${language.proficiency ? ` (${language.proficiency.toLowerCase()})` : ""}`).join(", ")}
            </p>
          )}
          {provider.services.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Services:</span> {provider.services.slice(0, 4).join(", ")}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href={provider.href}
          className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          View profile
        </Link>
        {provider.type === "DOCTOR" && (
          <Link
            href={`${provider.href}#book`}
            className="inline-flex items-center justify-center rounded-full border border-border px-4 py-2 text-xs font-semibold hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Book consultation
          </Link>
        )}
      </div>
    </article>
  );
}

export function DiscoveryResults({ results }: { results: DiscoveryResult[] }) {
  const [view, setView] = useState<"list" | "map">("list");

  if (results.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <h2 className="text-base font-semibold">No doctors match these filters</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Try widening the distance, choosing a nearby city, or removing a specialty or language filter.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">{results.length} doctors on this page</p>
        <div role="group" aria-label="Result view" className="inline-flex rounded-full border border-border p-0.5">
          <button
            type="button"
            onClick={() => setView("list")}
            aria-pressed={view === "list"}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ${view === "list" ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" /> List
          </button>
          <button
            type="button"
            onClick={() => setView("map")}
            aria-pressed={view === "map"}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ${view === "map" ? "bg-primary text-primary-foreground" : "hover:bg-accent"}`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" /> Map
          </button>
        </div>
      </div>

      {view === "map" ? (
        <div className="space-y-4">
          <ProviderMap results={results} />
          <div className="grid gap-3 md:grid-cols-2">
            {results.map((provider) => <ProviderCard key={`${provider.type}-${provider.id}`} provider={provider} />)}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {results.map((provider) => <ProviderCard key={`${provider.type}-${provider.id}`} provider={provider} />)}
        </div>
      )}
    </div>
  );
}
