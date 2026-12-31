import { notFound } from "next/navigation";
import { DoctorAssistant } from "@/components/doctor/assistant";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";
import { doctorAssistantEnabled } from "@/lib/assistant/features";
import { requirePageRole } from "@/lib/guards";

export const metadata = { title: "Assistant" };

export default async function DoctorAssistantPage() {
  if (!doctorAssistantEnabled()) notFound();
  await requirePageRole("DOCTOR");
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="Assistant">Find things by typing or speaking. It does not give medical advice or change records.</WorkspaceHeader>
      <DoctorAssistant />
    </div>
  );
}
