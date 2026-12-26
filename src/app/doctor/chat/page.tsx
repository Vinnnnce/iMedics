import { notFound } from "next/navigation";
import { ChatPanel } from "@/components/shared/chat-panel";
import { prisma } from "@/lib/prisma";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";
import Link from "next/link";
import { buildClinicalWorkspaceHref } from "@/lib/clinical-workspace";
import { buttonVariants } from "@/components/ui/button";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

export default async function DoctorChatPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  const patients = await prisma.patientAssignment.findMany({
    where: { doctorId: doctor.id, status: "ACTIVE", patient: { deletedAt: null } },
    include: { patient: { select: { id: true, firstName: true, lastName: true } } },
    take: 200,
  });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="Patient Chat">Message patients who are in your care.</WorkspaceHeader>
      {patients.length === 0 && <p className="rounded-xl border border-dashed bg-card p-5 text-sm text-muted-foreground">No active patients are available to message yet.</p>}
      <div className="flex flex-wrap gap-2">
        {patients.slice(0, 8).map(({ patient }) => (
          <Link
            key={patient.id}
            href={buildClinicalWorkspaceHref(patient.id)}
            className={buttonVariants({ variant: "outline", size: "sm", className: "rounded-lg" })}
          >
            Workspace: {patient.firstName} {patient.lastName}
          </Link>
        ))}
      </div>
      <ChatPanel startKey="patientId" contacts={patients.map((a) => ({ id: a.patient.id, name: `${a.patient.firstName} ${a.patient.lastName}` }))} />
    </div>
  );
}
