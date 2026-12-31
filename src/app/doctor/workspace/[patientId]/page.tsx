import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { z } from "zod";
import { AppointmentActions } from "@/components/shared/appointment-actions";
import { buttonVariants } from "@/components/ui/button";
import { visibleToDoctor } from "@/lib/booking";
import { findOpenCalls } from "@/lib/calls/open-calls";
import { ClinicalWorkspace } from "@/components/doctor/clinical-workspace";
import { requirePageRole } from "@/lib/guards";
import { findAccessiblePatient, getVerifiedDoctorProfile } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { ageFromDob, formatClinicDateTime, formatDate } from "@/lib/format";
import { writeAudit } from "@/lib/audit";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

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

  const doctor = await getVerifiedDoctorProfile(user);
  const openCalls = await findOpenCalls({ AND: [{ doctorId: doctor.id, patientId: patient.id }, visibleToDoctor] });

  // The visit being worked on can be closed from here once it has started.
  const visit = appointmentId && z.uuid().safeParse(appointmentId).success
    ? await prisma.appointment.findFirst({
        where: { id: appointmentId, doctorId: doctor.id, patientId: patient.id, status: { in: ["CONFIRMED", "IN_PROGRESS"] }, scheduledAt: { lte: new Date() } },
        select: { id: true },
      })
    : null;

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
    <div className="w-full space-y-4">
      <WorkspaceHeader title="Patient consultation">
        {patient.firstName} {patient.lastName} · Case {patient.caseNumber}
      </WorkspaceHeader>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <Link href="/doctor/booking-requests" className={buttonVariants({ variant: "ghost", size: "touch" })}>
          <ArrowLeft aria-hidden="true" /> Appointments
        </Link>
        {visit && <AppointmentActions appointmentId={visit.id} actions={[{ label: "Mark visit completed", status: "COMPLETED", primary: true }]} />}
      </div>

      {openCalls.map((call) => (
        <section key={call.id} aria-labelledby="video-consultation" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="video-consultation" className="text-base font-semibold">Video consultation</h2>
            <p className="text-sm font-medium text-success">Open now · {formatClinicDateTime(call.scheduledAt)} (WAT)</p>
            <p className="text-xs text-muted-foreground">Opens in a new tab, so your notes stay here.</p>
          </div>
          <Link href={`/doctor/booking-requests/${call.id}/call`} target="_blank" className={buttonVariants({ variant: "outline", size: "touch" })}>
            Open video window <ExternalLink aria-hidden="true" />
          </Link>
        </section>
      ))}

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
