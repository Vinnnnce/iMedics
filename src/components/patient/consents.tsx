"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type Consent = {
  id: string;
  action: string;
  status: "GRANTED" | "DENIED" | "WITHDRAWN" | "EXPIRED";
  legalBasis: string;
  resourceType: string;
  resourceId: string | null;
  version: string;
  capturedAt: string;
  expiresAt: string | null;
  withdrawnAt: string | null;
  withdrawalReason: string | null;
};

export function PatientConsents() {
  const [consents, setConsents] = useState<Consent[]>([]);
  const [facilities, setFacilities] = useState<{ id: string; laboratoryName: string }[]>([]);
  const [facilityId, setFacilityId] = useState("");
  const [action, setAction] = useState("RECORD_RELEASE");
  const [legalBasis, setLegalBasis] = useState("CONSENT");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [consentResponse, requestResponse] = await Promise.all([
        fetch("/api/patient/consents", { cache: "no-store" }),
        fetch("/api/patient/data-requests", { cache: "no-store" }),
      ]);
      const consentData = await consentResponse.json();
      const requestData = await requestResponse.json();
      if (!consentResponse.ok) throw new Error(consentData.error || "Could not load consents");
      setConsents(consentData.consents);
      setFacilities(requestData.facilities ?? []);
      setFacilityId((current) => current || requestData.facilities?.[0]?.id || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load consents");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { if (active) void load(); }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [load]);

  async function capture() {
    if (!facilityId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/patient/consents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId,
          action,
          legalBasis,
          resourceType: "PatientRecord",
          version: "patient-consent-v1",
          scope: { purpose: action.replaceAll("_", " ").toLowerCase() },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not capture consent");
      setNotice("Consent captured.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not capture consent");
    } finally {
      setSaving(false);
    }
  }

  async function withdraw(id: string) {
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/patient/consents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, reason: "Withdrawn by the patient from the patient portal" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not withdraw consent");
      setNotice("Consent withdrawn.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not withdraw consent");
    }
  }

  return (
    <Card className="rounded-xl border-border/80 shadow-none">
      <CardContent className="space-y-4 p-4">
        <div>
          <h2 className="text-base font-semibold">Consent records</h2>
          <p className="mt-1 text-sm text-muted-foreground">Capture and withdraw consent for treatment, disclosure, record release, or media release.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        {loading ? <p className="text-sm text-muted-foreground">Loading consents…</p> : (
          <>
            <div className="grid gap-3 rounded-lg border p-4 md:grid-cols-3">
              <label className="text-sm font-medium">Facility
                <select required value={facilityId} onChange={(event) => setFacilityId(event.target.value)} className="mt-1 block w-full rounded-md border bg-background p-2">
                  <option value="">Select facility</option>
                  {facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.laboratoryName}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Consent purpose
                <select value={action} onChange={(event) => setAction(event.target.value)} className="mt-1 block w-full rounded-md border bg-background p-2">
                  <option value="TREATMENT">Treatment</option>
                  <option value="SURGICAL_PROCEDURE">Surgical procedure</option>
                  <option value="DIAGNOSTIC_PROCEDURE">Diagnostic procedure</option>
                  <option value="DATA_DISCLOSURE">Data disclosure</option>
                  <option value="RECORD_RELEASE">Record release</option>
                  <option value="MEDIA_RELEASE">Media release</option>
                  <option value="RESEARCH">Research</option>
                  <option value="REPRESENTATIVE_AUTHORIZATION">Representative authorization</option>
                </select>
              </label>
              <label className="text-sm font-medium">Legal basis
                <select value={legalBasis} onChange={(event) => setLegalBasis(event.target.value)} className="mt-1 block w-full rounded-md border bg-background p-2">
                  <option value="CONSENT">Explicit consent</option>
                  <option value="PATIENT_AUTHORIZATION">Patient authorization</option>
                  <option value="VITAL_INTEREST">Vital interest</option>
                  <option value="LEGAL_OBLIGATION">Legal obligation</option>
                </select>
              </label>
            </div>
            <Button type="button" disabled={saving || !facilityId} onClick={() => void capture()}>
              {saving ? "Capturing…" : "Capture consent"}
            </Button>
            <div className="space-y-2">
              {!consents.length && <p className="text-sm text-muted-foreground">No consent records.</p>}
              {consents.map((consent) => (
                <article key={consent.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{consent.action.replaceAll("_", " ")} · {consent.status}</p>
                      <p className="text-muted-foreground">{consent.legalBasis} · Captured {new Date(consent.capturedAt).toLocaleString()}</p>
                    </div>
                    {consent.status === "GRANTED" && (
                      <Button type="button" size="sm" variant="outline" onClick={() => void withdraw(consent.id)}>Withdraw</Button>
                    )}
                  </div>
                  {consent.withdrawalReason && <p className="mt-2 text-muted-foreground">{consent.withdrawalReason}</p>}
                </article>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
