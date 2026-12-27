import { ClipboardList, FlaskConical, Image as ImageIcon, Pill, Stethoscope } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { formatDate } from "@/lib/format";

interface Entry {
  id: string;
  at: Date;
  kind: "consultation" | "lab" | "prescription" | "diagnostic";
  title: string;
  detail: string | null;
}

const ICONS = { consultation: Stethoscope, lab: FlaskConical, prescription: Pill, diagnostic: ImageIcon } as const;

export default async function PatientHistoryPage() {
  const user = await requirePageRole("PATIENT");
  const owner = { patient: { userId: user.id, deletedAt: null } };

  const [consultations, labs, prescriptions, diagnostics, studies, latestHistory] = await Promise.all([
    prisma.consultation.findMany({
      where: { ...owner, status: "FINALIZED" },
      orderBy: { finalizedAt: "desc" },
      take: 50,
      select: { id: true, createdAt: true, finalizedAt: true, chiefComplaint: true, diagnosis: true, doctor: { select: { user: { select: { name: true } } } } },
    }),
    prisma.labResult.findMany({ where: { ...owner, status: { not: "REJECTED" } }, orderBy: { testDate: "desc" }, take: 50, select: { id: true, testDate: true, panelType: true, labName: true } }),
    prisma.prescription.findMany({ where: owner, orderBy: { issuedAt: "desc" }, take: 50, select: { id: true, issuedAt: true, doctor: { select: { user: { select: { name: true } } } }, items: { select: { drugName: true } } } }),
    prisma.patientDocument.findMany({
      where: {
        patient: { userId: user.id, deletedAt: null },
        deletedAt: null,
        verifiedAt: { not: null },
        category: { in: ["LAB_REPORT", "DIAGNOSTIC_REPORT", "IMAGING_REPORT"] },
      },
      orderBy: { verifiedAt: "desc" },
      take: 50,
      select: { id: true, title: true, category: true, issuingFacility: true, issuedOn: true, verifiedAt: true, createdAt: true },
    }),
    prisma.diagnosticStudy.findMany({
      where: { patient: { userId: user.id, deletedAt: null }, status: "AVAILABLE" },
      orderBy: { studyDate: { sort: "desc", nulls: "last" } },
      take: 50,
      select: { id: true, modality: true, bodyPart: true, description: true, studyDate: true, createdAt: true },
    }),
    prisma.medicalHistory.findFirst({
      where: { patient: { userId: user.id, deletedAt: null } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, source: true, verifiedAt: true, createdAt: true, updatedAt: true, pastHistory: true, familyHistory: true, allergies: true, medications: true, smokingStatus: true },
    }),
  ]);

  const entries: Entry[] = [
    ...consultations.map((c) => ({
      id: c.id,
      at: c.finalizedAt ?? c.createdAt,
      kind: "consultation" as const,
      title: `Consultation with ${c.doctor.user.name}`,
      detail: [c.chiefComplaint && `Reason: ${c.chiefComplaint}`, c.diagnosis && `Diagnosis: ${c.diagnosis}`].filter(Boolean).join(" · ") || null,
    })),
    ...labs.map((l) => ({ id: l.id, at: l.testDate, kind: "lab" as const, title: `Lab test: ${l.panelType}`, detail: l.labName })),
    ...prescriptions.map((p) => ({
      id: p.id,
      at: p.issuedAt,
      kind: "prescription" as const,
      title: `Prescription from ${p.doctor.user.name}`,
      detail: p.items.map((i) => i.drugName).join(", ") || null,
    })),
    ...diagnostics.map((d) => ({
      id: d.id,
      at: d.verifiedAt ?? d.issuedOn ?? d.createdAt,
      kind: "diagnostic" as const,
      title: d.category === "LAB_REPORT" ? `Laboratory document: ${d.title}` : `Diagnostic document: ${d.title}`,
      detail: d.issuingFacility,
    })),
    ...studies.map((s) => ({
      id: s.id,
      at: s.studyDate ?? s.createdAt,
      kind: "diagnostic" as const,
      title: `Imaging study: ${s.modality}${s.bodyPart ? ` · ${s.bodyPart}` : ""}`,
      detail: s.description,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Case History</h1>
        <p className="mt-2 text-muted-foreground">Your consultations, tests and prescriptions over time</p>
      </div>

      {latestHistory && (
        <Card className="rounded-3xl border-border/80 shadow-none">
          <CardContent className="p-5 sm:p-6">
            <p className="text-sm font-semibold">Patient-entered medical history</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {latestHistory.source === "PATIENT_REPORTED"
                ? "Patient-reported"
                : latestHistory.source === "CLINICIAN_ENTERED"
                  ? "Clinician-entered"
                  : "Facility-authorised"}
              {" · "}
              {latestHistory.status === "COMPLETE" ? "Complete" : "Draft"}
              {" · "}
              Updated {formatDate(latestHistory.updatedAt)}
            </p>
            {latestHistory.verifiedAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                Clinically authorised on {formatDate(latestHistory.verifiedAt)}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {[latestHistory.pastHistory, latestHistory.familyHistory, latestHistory.allergies, latestHistory.medications]
                .filter((value) => Array.isArray(value) && value.length > 0)
                .map((value, index) => (
                  <span key={index} className="rounded-full bg-muted px-2 py-1 text-muted-foreground">
                    {["Past history", "Family history", "Allergies", "Medications"][index]}: {(value as unknown[]).length}
                  </span>
                ))}
              {latestHistory.smokingStatus && (
                <span className="rounded-full bg-muted px-2 py-1 text-muted-foreground">
                  Smoking: {latestHistory.smokingStatus}
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {entries.length === 0 && (
        <div className="flex items-center gap-2 rounded-3xl border border-dashed p-6 text-sm text-muted-foreground">
          <ClipboardList className="h-4 w-4" aria-hidden="true" /> Nothing in your history yet.
        </div>
      )}

      <div className="space-y-3">
        {entries.map((e) => {
          const Icon = ICONS[e.kind];
          return (
            <Card key={`${e.kind}-${e.id}`} className="rounded-3xl border-border/80 shadow-none">
              <CardContent className="flex flex-wrap items-start gap-3 p-5 sm:p-6">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{e.title}</p>
                  {e.detail && <p className="text-xs text-muted-foreground">{e.detail}</p>}
                </div>
                <p className="text-xs text-muted-foreground">{formatDate(e.at)}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
