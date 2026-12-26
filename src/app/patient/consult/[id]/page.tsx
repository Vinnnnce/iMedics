import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPatientProfile, requirePageRole } from "@/lib/guards";
import { writeAudit } from "@/lib/audit";
import { formatClinicDateTime, formatDate } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";

export default async function PatientConsultationDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageRole("PATIENT");
  const patient = await getPatientProfile(user.id);
  const { id } = await params;
  if (!patient || !z.string().uuid().safeParse(id).success) notFound();

  const report = await prisma.consultation.findFirst({
    where: { id, patientId: patient.id, status: "FINALIZED", patient: { userId: user.id, deletedAt: null } },
    select: {
      id: true, chiefComplaint: true, diagnosis: true, labFindings: true, imagingFindings: true,
      treatmentPlan: true, recommendations: true, followUpDate: true, finalizedAt: true,
      doctor: { select: { specialty: true, user: { select: { name: true } } } },
      appointment: { select: { scheduledAt: true } },
      prescriptions: { select: { id: true, status: true, items: { select: { id: true, drugName: true, dose: true, frequency: true, instructions: true } } } },
    },
  });
  if (!report) notFound();
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, action: "CONSULTATION_VIEWED", resourceType: "Consultation", resourceId: report.id });

  const sections = [
    { title: "Reason for your visit", content: report.chiefComplaint },
    { title: "Diagnosis", content: report.diagnosis },
    { title: "Laboratory findings", content: report.labFindings },
    { title: "Imaging findings", content: report.imagingFindings },
    { title: "Your treatment plan", content: report.treatmentPlan },
    { title: "Recommendations", content: report.recommendations },
  ].filter((section) => section.content);

  return (
    <div className="space-y-4">
      <Link href="/patient/consult" className="text-sm text-muted-foreground hover:text-foreground">← Back to consultations</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Your consultation</h1>
        <a href={`/api/consultations/${report.id}/pdf`} className={buttonVariants({ variant: "outline", size: "sm", className: "rounded-full" })}>Download summary</a>
      </div>
      <div className="rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{report.diagnosis || report.chiefComplaint || "Consultation report"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{report.doctor.user.name}{report.doctor.specialty ? ` · ${report.doctor.specialty}` : ""}</p>
            <p className="mt-1 text-xs text-muted-foreground">{report.appointment ? `Visit ${formatClinicDateTime(report.appointment.scheduledAt)}` : report.finalizedAt ? `Finalized ${formatDate(report.finalizedAt)}` : "Finalized consultation"}</p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">Finalized</span>
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,1.8fr)_minmax(12rem,1fr)]">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Visit details</h2>
          <p className="mt-4 text-xs text-muted-foreground">YOUR DOCTOR</p>
          <p className="mt-1 text-sm font-medium">{report.doctor.user.name}</p>
          {report.doctor.specialty && <p className="mt-1 text-xs text-muted-foreground">{report.doctor.specialty}</p>}
          <Link href="/patient/consult#messages-heading" className="mt-4 inline-block text-xs font-medium underline-offset-4 hover:underline">Care team messages →</Link>
          <div className="mt-4 border-t pt-4">
            <p className="text-xs text-muted-foreground">PATIENT</p>
            <p className="mt-1 text-sm font-medium">{patient.firstName} {patient.lastName}</p>
            <p className="mt-1 text-xs text-muted-foreground">{patient.caseNumber}</p>
            <Link href="/patient/case-file" className="mt-3 inline-block text-xs font-medium underline-offset-4 hover:underline">Manage health record →</Link>
          </div>
        </section>
        <section className="rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Your care summary</h2>
          <p className="mt-1 text-xs text-muted-foreground">Finalized by {report.doctor.user.name}{report.finalizedAt ? ` · ${formatDate(report.finalizedAt)}` : ""}</p>
          <div className="mt-4 space-y-2">
            {sections.length === 0 && <p className="text-sm text-muted-foreground">No summary details were recorded.</p>}
            {sections.map((section) => (
              <div key={section.title} className="rounded-lg bg-muted/60 p-3">
                <h3 className="text-xs font-semibold">{section.title}</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm">{section.content}</p>
              </div>
            ))}
            {report.followUpDate && <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Follow-up recommended: {formatDate(report.followUpDate)}</div>}
          </div>
        </section>
        <aside className="rounded-xl border bg-card p-4">
          <h2 className="font-semibold">Your prescriptions</h2>
          {report.prescriptions.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No prescriptions linked to this consultation.</p>}
          {report.prescriptions.map((prescription) => (
            <div key={prescription.id} className="mt-3 space-y-3 border-b pb-3 text-sm">
              {prescription.items.map((item) => (
                <div key={item.id}>
                  <p className="font-medium">{item.drugName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{[item.dose, item.frequency, item.instructions].filter(Boolean).join(" · ")}</p>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">Status: {prescription.status.toLowerCase().replace(/_/g, " ")}</p>
            </div>
          ))}
          <Link href="/patient/prescriptions" className="mt-4 inline-block text-xs font-medium underline-offset-4 hover:underline">View prescriptions →</Link>
          <div className="mt-5 border-t pt-4">
            <h2 className="font-semibold">Visit documents</h2>
            <a href={`/api/consultations/${report.id}/pdf`} className="mt-3 block rounded-lg bg-muted/60 p-3 text-sm font-medium hover:bg-muted">Consultation summary · PDF ↓</a>
          </div>
        </aside>
      </div>
    </div>
  );
}
