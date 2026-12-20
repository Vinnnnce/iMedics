"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { coordinatePairError } from "@/lib/discovery/geo";

/**
 * Optional latitude/longitude capture for provider profiles. Coordinates are
 * only used to calculate distance in patient search; they never expose a
 * patient's location and are optional for every provider.
 */
export function CoordinateFields({
  idPrefix,
  latitude,
  longitude,
  onLatitudeChange,
  onLongitudeChange,
}: {
  idPrefix: string;
  latitude: string;
  longitude: string;
  onLatitudeChange: (value: string) => void;
  onLongitudeChange: (value: string) => void;
}) {
  const error = coordinatePairError(latitude, longitude);
  return (
    <fieldset className="space-y-3 sm:col-span-2">
      <legend className="text-sm font-medium">Map coordinates (optional)</legend>
      <p className="text-xs text-muted-foreground">
        Used only to calculate distance in patient search. Enter the coordinates of your consulting address, not a
        private residence. Leave both blank to keep your profile out of distance-based results.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-latitude`}>Latitude</Label>
          <Input
            id={`${idPrefix}-latitude`}
            type="number"
            inputMode="decimal"
            step="any"
            min={-90}
            max={90}
            placeholder="e.g. 6.5244"
            value={latitude}
            onChange={(event) => onLatitudeChange(event.target.value)}
            aria-invalid={Boolean(error)}
            className="rounded-lg"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-longitude`}>Longitude</Label>
          <Input
            id={`${idPrefix}-longitude`}
            type="number"
            inputMode="decimal"
            step="any"
            min={-180}
            max={180}
            placeholder="e.g. 3.3792"
            value={longitude}
            onChange={(event) => onLongitudeChange(event.target.value)}
            aria-invalid={Boolean(error)}
            className="rounded-lg"
          />
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </fieldset>
  );
}
