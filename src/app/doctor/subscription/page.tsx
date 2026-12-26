import { SubscriptionManager } from "@/components/doctor/subscription-manager";
import { requirePageRole } from "@/lib/guards";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

export default async function DoctorSubscriptionPage() {
  await requirePageRole("DOCTOR");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="Subscription">
          Choose a plan to unlock video and audio consultations, AI tools and analytics. Chat with your patients and your
          directory listing are always included.
      </WorkspaceHeader>
      <SubscriptionManager />
    </div>
  );
}
