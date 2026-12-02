"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface SwitcherFacility {
  facilityId: string;
  facilityName: string;
  facilityRole: string;
}

const labelFor = (role: string) => role.toLowerCase().replace(/_/g, " ");

/**
 * Lists the facilities the signed-in user is an active member of and remembers the choice.
 * The server re-validates membership on every request, so this only selects, it never grants.
 */
export function FacilitySwitcher({ facilities, destination = "/lab/dashboard" }: { facilities: SwitcherFacility[]; destination?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(facilityId: string) {
    setPending(facilityId);
    setError(null);
    try {
      const response = await fetch("/api/facility/memberships", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facilityId }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string; correlationId?: string };
        setError(`${body.error ?? "Could not select that facility"}${body.correlationId ? ` (reference ${body.correlationId})` : ""}`);
        return;
      }
      router.push(destination);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-2" aria-label="Your facilities">
        {facilities.map((facility) => (
          <li key={facility.facilityId} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div className="flex min-w-0 items-center gap-3">
              <Building2 className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{facility.facilityName}</p>
                <p className="text-xs capitalize text-muted-foreground">{labelFor(facility.facilityRole)}</p>
              </div>
            </div>
            <Button type="button" size="sm" disabled={pending !== null} onClick={() => choose(facility.facilityId)} data-testid={`button-select-facility-${facility.facilityId}`}>
              {pending === facility.facilityId ? "Opening…" : "Open"}
            </Button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
