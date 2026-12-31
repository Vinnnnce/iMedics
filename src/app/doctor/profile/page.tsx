import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";
import { ProfessionalProfileForm } from "@/components/doctor/professional-profile-form";
import { formatDoctorNumber } from "@/lib/doctor-number";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

export default async function DoctorProfilePage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  const cvFile = doctor.cvFileId ? await prisma.doctorFile.findUnique({ where: { id: doctor.cvFileId }, select: { fileName: true } }) : null;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="Professional profile">
          Doctor number {formatDoctorNumber(doctor.doctorNumber)}. What patients see on your public profile; nothing is published until you provide it.
      </WorkspaceHeader>
      <ProfessionalProfileForm
        initial={{
          professionalTitle: doctor.professionalTitle,
          qualifications: doctor.qualifications,
          clinicalInterests: doctor.clinicalInterests,
          conditionsTreated: doctor.conditionsTreated,
          proceduresPerformed: doctor.proceduresPerformed,
          patientCarePhilosophy: doctor.patientCarePhilosophy,
          consultationApproach: doctor.consultationApproach,
          whenToBookGuidance: doctor.whenToBookGuidance,
          consultationModes: doctor.consultationModes,
          linkedinUrl: doctor.linkedinUrl,
          linkedinPublic: doctor.linkedinPublic,
          cvFileName: cvFile?.fileName ?? null,
          cvFileId: doctor.cvFileId,
          licensingAuthority: doctor.licensingAuthority,
          licenseExpiry: doctor.licenseExpiry ? doctor.licenseExpiry.toISOString().slice(0, 10) : null,
          licensePublic: doctor.licensePublic,
          professionalMemberships: doctor.professionalMemberships,
          awards: doctor.awards,
          hospitalAffiliations: doctor.hospitalAffiliations,
          latitude: doctor.latitude,
          longitude: doctor.longitude,
        }}
      />
    </div>
  );
}
