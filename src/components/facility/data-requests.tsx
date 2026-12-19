"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type RequestStatus = "PENDING" | "IN_REVIEW" | "FULFILLED" | "DENIED" | "CANCELLED";
type DataRequest = {
  id: string;
  patientId: string;
  type: "ACCESS" | "CORRECTION" | "DISCLOSURE";
  legalBasis: "PATIENT_AUTHORIZATION" | "CONSENT" | "CONTRACT" | "LEGAL_OBLIGATION" | "PUBLIC_TASK" | "VITAL_INTEREST" | "LEGITIMATE_INTEREST" | "EMERGENCY_CARE";
  consentCapturedAt?: string | null;
  consentVersion?: string | null;
  status: RequestStatus;
  details: string;
  response?: string | null;
  createdAt: string;
  patient: { caseNumber: string; firstName: string; lastName: string };
  clinicalDocument?: { documentNumber: string; title: string } | null;
};

const TYPE_LABEL = { ACCESS: "Access", CORRECTION: "Correction", DISCLOSURE: "Disclosure history" } as const;
const STATUS_LABEL: Record<RequestStatus, string> = {
  PENDING: "Pending", IN_REVIEW: "In review", FULFILLED: "Completed", DENIED: "Declined", CANCELLED: "Cancelled",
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

export function FacilityDataRequests() {
  const [requests, setRequests] = useState<DataRequest[]>([]);
  const [status, setStatus] = useState<"ALL" | RequestStatus>("ALL");
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const query = status === "ALL" ? "" : `?status=${status}`;
      const response = await fetch(`/api/facility/data-requests${query}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load requests");
      setRequests(data.requests);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load requests");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { if (active) void load(); }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [load]);

  async function act(id: string, action: "START_REVIEW" | "FULFILL" | "DENY") {
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/facility/data-requests/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(action === "START_REVIEW" ? {} : { response: responses[id] ?? "" }) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update request");
      setNotice("Request status updated.");
      setResponses((current) => ({ ...current, [id]: "" }));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update request");
    } finally {
      setBusyId("");
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Patient data requests</h1>
            <p className="mt-1 text-sm text-muted-foreground">Review access, correction, and disclosure-history requests within your authorized patient scope.</p>
          </div>
          <select aria-label="Filter requests" value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="rounded-md border bg-background p-2 text-sm">
            <option value="ALL">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        {loading ? <p className="text-sm text-muted-foreground">Loading requests…</p> : !requests.length ? (
          <p className="text-sm text-muted-foreground">No requests match this filter.</p>
        ) : (
          <div className="space-y-3">
            {requests.map((request) => {
              const open = request.status === "PENDING" || request.status === "IN_REVIEW";
              return (
                <article key={request.id} className="rounded-lg border p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <p className="font-semibold">{request.patient.firstName} {request.patient.lastName} · {request.patient.caseNumber}</p>
                      <p className="text-sm text-muted-foreground">{TYPE_LABEL[request.type]} · {STATUS_LABEL[request.status]} · {new Date(request.createdAt).toLocaleDateString()}</p>
                    </div>
                  </div>
                  {request.clinicalDocument && <p className="mt-3 text-sm">Document: {request.clinicalDocument.documentNumber} — {request.clinicalDocument.title}</p>}
                  <p className="mt-2 text-sm text-muted-foreground">Legal basis: {LEGAL_BASIS_LABEL[request.legalBasis]}</p>
                  <p className="mt-3 whitespace-pre-wrap text-sm">{request.details}</p>
                  {request.response && <p className="mt-3 whitespace-pre-wrap border-t pt-3 text-sm"><span className="font-medium">Response: </span>{request.response}</p>}
                  {open && (
                    <div className="mt-4 space-y-3 border-t pt-3">
                      {(request.status === "IN_REVIEW" || request.status === "PENDING") && (
                        <label className="block text-sm font-medium">
                          Outcome / next steps
                          <textarea maxLength={4000} minLength={10} value={responses[request.id] ?? ""} onChange={(event) => setResponses((current) => ({ ...current, [request.id]: event.target.value }))} rows={3} className="mt-1 block w-full rounded-md border bg-background p-2" placeholder="Document what was provided, corrected, or why the request cannot be fulfilled." />
                        </label>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {request.status === "PENDING" && <Button disabled={busyId === request.id} variant="outline" onClick={() => void act(request.id, "START_REVIEW")}>Start review</Button>}
                        <Button disabled={busyId === request.id || (responses[request.id] ?? "").trim().length < 10} onClick={() => void act(request.id, "FULFILL")}>Complete</Button>
                        <Button disabled={busyId === request.id || (responses[request.id] ?? "").trim().length < 10} variant="destructive" onClick={() => void act(request.id, "DENY")}>Decline</Button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
