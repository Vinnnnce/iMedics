"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type FacilityOption = { id: string; laboratoryName: string };
type DocumentOption = { id: string; facilityId: string; documentNumber: string; title: string };
type Disclosure = { id: string; description: string; documentTitle: string | null; occurredAt: string };
type DataRequest = {
  id: string;
  type: "ACCESS" | "CORRECTION" | "DISCLOSURE";
  legalBasis: "PATIENT_AUTHORIZATION" | "CONSENT" | "CONTRACT" | "LEGAL_OBLIGATION" | "PUBLIC_TASK" | "VITAL_INTEREST" | "LEGITIMATE_INTEREST" | "EMERGENCY_CARE";
  consentCapturedAt?: string | null;
  consentVersion?: string | null;
  status: "PENDING" | "IN_REVIEW" | "FULFILLED" | "DENIED" | "CANCELLED";
  details: string;
  response?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  facility: FacilityOption;
  clinicalDocument?: Pick<DocumentOption, "documentNumber" | "title"> | null;
};

const TYPE_LABEL: Record<DataRequest["type"], string> = {
  ACCESS: "Access to my records",
  CORRECTION: "Correct a record",
  DISCLOSURE: "Disclosure history",
};

const STATUS_LABEL: Record<DataRequest["status"], string> = {
  PENDING: "Submitted",
  IN_REVIEW: "In review",
  FULFILLED: "Completed",
  DENIED: "Declined",
  CANCELLED: "Cancelled",
};

const LEGAL_BASIS_LABEL: Record<DataRequest["legalBasis"], string> = {
  PATIENT_AUTHORIZATION: "Patient authorization",
  CONSENT: "Explicit consent",
  CONTRACT: "Contract",
  LEGAL_OBLIGATION: "Legal obligation",
  PUBLIC_TASK: "Public task",
  VITAL_INTEREST: "Vital interest",
  LEGITIMATE_INTEREST: "Legitimate interest",
  EMERGENCY_CARE: "Emergency care",
};

export function PatientDataRequests() {
  const [requests, setRequests] = useState<DataRequest[]>([]);
  const [facilities, setFacilities] = useState<FacilityOption[]>([]);
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [disclosures, setDisclosures] = useState<Disclosure[]>([]);
  const [facilityId, setFacilityId] = useState("");
  const [type, setType] = useState<DataRequest["type"]>("ACCESS");
  const [legalBasis, setLegalBasis] = useState<DataRequest["legalBasis"]>("PATIENT_AUTHORIZATION");
  const [clinicalDocumentId, setClinicalDocumentId] = useState("");
  const [details, setDetails] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const eligibleDocuments = useMemo(
    () => documents.filter((document) => document.facilityId === facilityId),
    [documents, facilityId],
  );

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/patient/data-requests", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load data requests");
      setRequests(data.requests);
      setFacilities(data.facilities);
      setDocuments(data.documents);
      setDisclosures(data.disclosures);
      setFacilityId((current) => current || data.facilities[0]?.id || "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load data requests");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { if (active) void load(); }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/patient/data-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          facilityId,
          type,
          legalBasis,
          ...(legalBasis === "CONSENT" ? { consentVersion: "patient-data-request-v1" } : {}),
          details,
          ...(type === "CORRECTION" && clinicalDocumentId ? { clinicalDocumentId } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not submit the request");
      setDetails("");
      setClinicalDocumentId("");
      setNotice("Your request has been submitted to the facility.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit the request");
    } finally {
      setSaving(false);
    }
  }

  async function cancel(id: string) {
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/patient/data-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "CANCEL" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not cancel the request");
      setNotice("The request was cancelled.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel the request");
    }
  }

  return (
    <Card className="rounded-xl border-border/80 shadow-none">
      <CardContent className="space-y-5 p-4">
        <div>
          <h2 className="text-base font-semibold">Requests about my health records</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask a facility connected to your records for access, a correction, or a history of disclosures.
          </p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        {loading ? <p className="text-sm text-muted-foreground">Loading requests…</p> : (
          <>
            <form onSubmit={submit} className="space-y-3 rounded-lg border p-4">
              <label className="block text-sm font-medium">
                Facility
                <select required value={facilityId} onChange={(event) => { setFacilityId(event.target.value); setClinicalDocumentId(""); }} className="mt-1 block w-full rounded-md border bg-background p-2">
                  <option value="">Select a facility</option>
                  {facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.laboratoryName}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium">
                Request type
                <select value={type} onChange={(event) => { setType(event.target.value as DataRequest["type"]); setClinicalDocumentId(""); }} className="mt-1 block w-full rounded-md border bg-background p-2">
                  {Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium">
                Legal basis
                <select value={legalBasis} onChange={(event) => setLegalBasis(event.target.value as DataRequest["legalBasis"])} className="mt-1 block w-full rounded-md border bg-background p-2">
                  {Object.entries(LEGAL_BASIS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              {type === "CORRECTION" && (
                <label className="block text-sm font-medium">
                  Related released document (optional)
                  <select value={clinicalDocumentId} onChange={(event) => setClinicalDocumentId(event.target.value)} className="mt-1 block w-full rounded-md border bg-background p-2">
                    <option value="">No specific document</option>
                    {eligibleDocuments.map((document) => <option key={document.id} value={document.id}>{document.documentNumber} — {document.title}</option>)}
                  </select>
                </label>
              )}
              <label className="block text-sm font-medium">
                What are you requesting?
                <textarea required minLength={10} maxLength={4000} value={details} onChange={(event) => setDetails(event.target.value)} rows={4} className="mt-1 block w-full rounded-md border bg-background p-2" placeholder={type === "CORRECTION" ? "Describe the information you believe is inaccurate and the correction you are requesting." : "Describe the records, dates, or disclosure information you are requesting."} />
              </label>
              <Button type="submit" disabled={saving || !facilityId}>
                {saving ? "Submitting…" : "Submit request"}
              </Button>
              {!facilities.length && <p className="text-sm text-muted-foreground">No facility is currently linked to your records.</p>}
            </form>
            <div className="space-y-3">
              <h3 className="font-semibold">My requests</h3>
              {!requests.length && <p className="text-sm text-muted-foreground">You have not submitted any requests.</p>}
              {requests.map((request) => (
                <article key={request.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{TYPE_LABEL[request.type]} · {STATUS_LABEL[request.status]}</p>
                      <p className="text-sm text-muted-foreground">{request.facility.laboratoryName} · {new Date(request.createdAt).toLocaleDateString()}</p>
                    </div>
                    {(request.status === "PENDING" || request.status === "IN_REVIEW") && (
                      <Button type="button" variant="outline" size="sm" onClick={() => void cancel(request.id)}>Cancel</Button>
                    )}
                  </div>
                  {request.clinicalDocument && <p className="mt-2 text-sm">Document: {request.clinicalDocument.documentNumber} — {request.clinicalDocument.title}</p>}
                  <p className="mt-2 text-sm text-muted-foreground">Legal basis: {LEGAL_BASIS_LABEL[request.legalBasis]}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm">{request.details}</p>
                  {request.response && <p className="mt-3 whitespace-pre-wrap border-t pt-3 text-sm"><span className="font-medium">Facility response: </span>{request.response}</p>}
                </article>
              ))}
            </div>
            <div className="space-y-3 border-t pt-4">
              <div>
                <h3 className="font-semibold">Recorded sharing and access activity</h3>
                <p className="text-sm text-muted-foreground">This shows sharing and access events recorded by iMedics.</p>
              </div>
              {!disclosures.length && <p className="text-sm text-muted-foreground">No recorded sharing or access events.</p>}
              {disclosures.map((event) => (
                <div key={event.id} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">{event.description}</p>
                  {event.documentTitle && <p>{event.documentTitle}</p>}
                  <p className="text-muted-foreground">{new Date(event.occurredAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
