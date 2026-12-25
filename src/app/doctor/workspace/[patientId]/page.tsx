import { notFound } from "next/navigation";
import { ClinicalWorkspace } from "@/components/doctor/clinical-workspace";
import { requirePageRole } from "@/lib/guards";
import { findAccessiblePatient } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { ageFromDob, formatDate } from "@/lib/format";
import { writeAudit } from "@/lib/audit";

function labels(value: unknown, keys: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) =>
      item && typeof item === "object"
        ? keys.map((key) => (item as Record<string, unknown>)[key]).find((value) => typeof value === "string")
        : null,
    )
    .filter((value): value is string => typeof value === "string");
}

export default async function DoctorClinicalWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ patientId: string }>;
  searchParams: Promise<{ appointmentId?: string }>;
}) {
  const user = await requirePageRole("DOCTOR");
  const { patientId } = await params;
  const { appointmentId } = await searchParams;

  let patient;
  try {
    patient = await findAccessiblePatient(user, patientId);
  } catch {
    notFound();
  }

  const [history, consultations, labResults] = await Promise.all([
    prisma.medicalHistory.findFirst({
      where: { patientId: patient.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.consultation.findMany({
      where: { patientId: patient.id },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, chiefComplaint: true, status: true, createdAt: true, finalizedAt: true },
    }),
    prisma.labResult.findMany({
      where: { patientId: patient.id },
      orderBy: { testDate: "desc" },
      take: 5,
      select: { id: true, panelType: true, status: true, testDate: true, createdAt: true },
    }),
  ]);

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "CLINICAL_WORKSPACE_VIEWED",
    resourceType: "Patient",
    resourceId: patient.id,
    details: appointmentId ? { appointmentId } : undefined,
  });

  return (
    <div className="mx-auto max-w-[1500px] space-y-4 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Clinical consultation workspace</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Patient context, live messaging and clinical records
        </p>
      </div>

      <ClinicalWorkspace
        patient={{
          id: patient.id,
          name: `${patient.firstName} ${patient.lastName}`,
          caseNumber: patient.caseNumber,
          age: ageFromDob(patient.dateOfBirth),
          gender: patient.gender.charAt(0) + patient.gender.slice(1).toLowerCase(),
          allergies: labels(history?.allergies, ["allergen", "name"]),
          conditions: labels(history?.pastHistory, ["diagnosis", "condition", "name"]),
          medications: labels(history?.medications, ["name"]),
        }}
        contacts={[{ id: patient.id, name: `${patient.firstName} ${patient.lastName}` }]}
        consultations={consultations.map((item) => ({
          id: item.id,
          title: item.chiefComplaint || "Consultation report",
          status: item.status === "FINALIZED" ? "Finalized" : "Draft",
          date: formatDate(item.finalizedAt ?? item.createdAt),
        }))}
        labResults={labResults.map((item) => ({
          id: item.id,
          title: item.panelType,
          status: item.status.charAt(0) + item.status.slice(1).toLowerCase(),
          date: formatDate(item.testDate ?? item.createdAt),
        }))}
        appointmentId={appointmentId}
      />
    </div>
  );
}
