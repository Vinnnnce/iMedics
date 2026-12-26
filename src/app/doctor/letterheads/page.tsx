import { notFound } from "next/navigation";
import { LetterheadManager, type LetterheadRow } from "@/components/his/letterhead-manager";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

export default async function DoctorLetterheadsPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();
  const letterheads = await prisma.letterheadProfile.findMany({
    where: { userId: doctor.userId, active: true },
    orderBy: { createdAt: "asc" },
  });
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="My letterheads">
          Your personal letterhead is used on consultation reports you issue from your independent practice.
          When you work under a hospital, that hospital&apos;s letterhead is used instead — you cannot issue
          documents under another facility&apos;s registration.
      </WorkspaceHeader>
      <LetterheadManager base="/api/doctors/me/letterheads" facilityMode={false} letterheads={letterheads as LetterheadRow[]} />
    </div>
  );
}
