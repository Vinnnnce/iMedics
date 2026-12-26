import Link from "next/link";
import { InvestigationReportFolders } from "@/components/investigations/report-folders";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CaseFileExplorer } from "@/components/case-file/case-file-explorer";
import { PatientAssistant } from "@/components/patient/patient-assistant";
import { prisma } from "@/lib/prisma";
import { getPatientProfile, requirePageRole } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { loadReleasedEntries } from "@/lib/case-file/entries";
import { ageFromDob, formatDate } from "@/lib/format";
import { calculateBMI } from "@/lib/bmi";
import { notFound } from "next/navigation";
import { PATIENT_HEALTH_LINKS } from "@/lib/navigation";

// Pull display text out of the loosely-structured JSON lists on a medical history.
function labels(value: unknown, keys: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (item && typeof item === "object" ? keys.map((k) => (item as Record<string, unknown>)[k]).find((v) => typeof v === "string" && v) : null))
    .filter((v): v is string => typeof v === "string");
}

/**
 * The patient's view of their central case file. Only released, approved or
 * verified items are ever included: drafts, blank forms, internal templates
 * and unreleased clinical documents are never queried here, so the patient
 * view cannot expose them.
 */
export default async function PatientCaseFilePage() {
  const user = await requirePageRole("PATIENT");
  const patient = await getPatientProfile(user.id);
  if (!patient) notFound();

  const [careTeam, history, entries] = await Promise.all([
    prisma.patientAssignment.findMany({ take: 100,
      where: { patientId: patient.id, status: "ACTIVE" },
      include: { doctor: { select: { specialty: true, user: { select: { name: true } } } } },
    }),
    prisma.medicalHistory.findFirst({ where: { patientId: patient.id }, orderBy: { createdAt: "desc" } }),
    loadReleasedEntries(patient.id),
  ]);

  // Every patient case-file view is recorded in the platform audit trail.
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_CASE_FILE_VIEWED",
    resourceType: "Patient",
    resourceId: patient.id,
  });

  const bmi = calculateBMI(patient.height, patient.weight);
  const allergies = labels(history?.allergies, ["allergen", "name"]);
  const conditions = labels(history?.pastHistory, ["diagnosis", "condition", "name"]);

  const details: [string, string | null][] = [
    ["Case number", patient.caseNumber],
    ["Age", `${ageFromDob(patient.dateOfBirth)} (born ${formatDate(patient.dateOfBirth)})`],
    ["Sex", patient.gender.charAt(0) + patient.gender.slice(1).toLowerCase()],
    ["Blood group / genotype", [patient.bloodGroup, patient.genotype].filter(Boolean).join(" / ") || null],
    ["Height / weight", patient.height && patient.weight ? `${patient.height} cm / ${patient.weight} kg${bmi ? ` (BMI ${bmi.value})` : ""}` : null],
    ["Occupation", patient.occupation],
    ["Address", [patient.addressLine1, patient.city, patient.state].filter(Boolean).join(", ") || null],
    ["Emergency contact", patient.ecName ? `${patient.ecName}${patient.ecRelationship ? ` (${patient.ecRelationship})` : ""}${patient.ecPhone ? ` — ${patient.ecPhone}` : ""}` : null],
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">
          {patient.firstName} {patient.lastName}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Your health record and released documents</p>
      </div>

      <nav aria-label="More health information" className="space-y-3">
        <h2 className="text-base font-semibold">Explore your health</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {PATIENT_HEALTH_LINKS.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 w-full justify-start rounded-lg whitespace-normal")}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </div>
      </nav>

      <Card className="rounded-xl border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Personal details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
          {details.map(([label, value]) => (
            <div key={label}>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p>{value || "—"}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="rounded-xl border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Health summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Allergies</p>
            {allergies.length ? <div className="flex flex-wrap gap-2">{allergies.map((a) => <Badge key={a} variant="outline" className="rounded-lg">{a}</Badge>)}</div> : <p className="text-muted-foreground">None recorded</p>}
          </div>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Past conditions</p>
            {conditions.length ? <div className="flex flex-wrap gap-2">{conditions.map((c) => <Badge key={c} variant="outline" className="rounded-lg">{c}</Badge>)}</div> : <p className="text-muted-foreground">None recorded</p>}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-xl border-border/80 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">Your care team</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {careTeam.length === 0 && <p className="text-muted-foreground">No doctors yet. Book an appointment to get started.</p>}
          {careTeam.map((c) => (
            <p key={c.id}>
              {c.doctor.user.name} {c.doctor.specialty && <span className="text-muted-foreground">— {c.doctor.specialty}</span>}
            </p>
          ))}
        </CardContent>
      </Card>

      <CaseFileExplorer entries={entries} viewLabel="Released documents approved for you" />

      <PatientAssistant />
      <InvestigationReportFolders patientId={patient.id} viewer="PATIENT" />
    </div>
  );
}
