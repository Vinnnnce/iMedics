import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/guards";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { PortfolioManager } from "@/components/doctor/portfolio-manager";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

export default async function DoctorPortfolioPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getVerifiedDoctorProfile(user);
  if (!doctor) notFound();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="Portfolio">
          Your education, work history, publications, talks and case studies. Items stay private until you publish them.
      </WorkspaceHeader>
      <PortfolioManager />
    </div>
  );
}
