"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient } from "@/lib/api-client";

interface Profile {
  bloodGroup: string | null;
  genotype: string | null;
  ecName: string | null;
  ecRelationship: string | null;
  ecPhone: string | null;
  ecAddress: string | null;
  visibility: "PRIVATE" | "CARE_TEAM" | "EMERGENCY_AUTHORITIES";
  updatedAt: string | null;
  latestHistory: { allergies: unknown; medications: unknown; pastHistory: unknown } | null;
}

function countList(value: unknown) {
  return Array.isArray(value) ? value.length : 0;
}

export function PatientEmergencyProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      void apiClient.get<{ emergencyProfile: Profile | null }>("/patient/emergency-profile")
        .then((data) => setProfile(data.emergencyProfile))
        .catch((caught) => setError(caught instanceof Error ? caught.message : "Could not load your emergency profile"));
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, []);

  const patch = (changes: Partial<Profile>) => setProfile((current) => current ? { ...current, ...changes } : current);

  const save = async () => {
    if (!profile) return;
    setBusy(true);
    setError("");
    try {
      const data = await apiClient.patch<{ emergencyProfile: Profile }>("/patient/emergency-profile", {
        bloodGroup: profile.bloodGroup,
        genotype: profile.genotype,
        ecName: profile.ecName,
        ecRelationship: profile.ecRelationship,
        ecPhone: profile.ecPhone,
        ecAddress: profile.ecAddress,
        visibility: profile.visibility,
      });
      setProfile((current) => current ? { ...current, ...data.emergencyProfile } : data.emergencyProfile);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your emergency profile");
    } finally {
      setBusy(false);
    }
  };

  if (!profile) {
    return <p className="text-sm text-muted-foreground">{error || "Loading your emergency profile…"}</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Emergency profile</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Keep essential contact and medical information current. Visibility is controlled by you and may be restricted by local law.
        </p>
      </div>

      <Card className="rounded-3xl">
        <CardContent className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="emergency-blood">Blood group</Label>
            <Input id="emergency-blood" value={profile.bloodGroup ?? ""} maxLength={10} onChange={(event) => patch({ bloodGroup: event.target.value || null })} placeholder="For example: O+" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="emergency-genotype">Genotype</Label>
            <Input id="emergency-genotype" value={profile.genotype ?? ""} maxLength={20} onChange={(event) => patch({ genotype: event.target.value || null })} placeholder="For example: AA" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="emergency-name">Emergency contact</Label>
            <Input id="emergency-name" value={profile.ecName ?? ""} maxLength={160} onChange={(event) => patch({ ecName: event.target.value || null })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="emergency-relationship">Relationship</Label>
            <Input id="emergency-relationship" value={profile.ecRelationship ?? ""} maxLength={100} onChange={(event) => patch({ ecRelationship: event.target.value || null })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="emergency-phone">Contact phone</Label>
            <Input id="emergency-phone" value={profile.ecPhone ?? ""} maxLength={50} onChange={(event) => patch({ ecPhone: event.target.value || null })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="emergency-address">Contact address</Label>
            <Input id="emergency-address" value={profile.ecAddress ?? ""} maxLength={500} onChange={(event) => patch({ ecAddress: event.target.value || null })} />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-3xl">
        <CardContent className="space-y-3 p-5">
          <div>
            <Label htmlFor="emergency-visibility">Profile visibility</Label>
            <select
              id="emergency-visibility"
              value={profile.visibility}
              onChange={(event) => patch({ visibility: event.target.value as Profile["visibility"] })}
              className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
            >
              <option value="PRIVATE">Private — only me</option>
              <option value="CARE_TEAM">Share with my active care team</option>
              <option value="EMERGENCY_AUTHORITIES">Emergency-authority access where locally permitted</option>
            </select>
          </div>
          <p className="text-xs text-muted-foreground">
            Visibility does not bypass clinical authorization, emergency break-glass controls or local legal requirements.
          </p>
        </CardContent>
      </Card>

      {profile.latestHistory && (
        <Card className="rounded-3xl">
          <CardContent className="grid gap-3 p-5 text-sm sm:grid-cols-3">
            <p>Allergies: {countList(profile.latestHistory.allergies)}</p>
            <p>Medications: {countList(profile.latestHistory.medications)}</p>
            <p>Past conditions: {countList(profile.latestHistory.pastHistory)}</p>
          </CardContent>
        </Card>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="button" className="rounded-lg" disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Save emergency profile"}
      </Button>
    </div>
  );
}
