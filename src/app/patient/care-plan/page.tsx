import { requirePageRole } from "@/lib/guards";
import { PatientCarePlan } from "@/components/patient/care-plan";

export default async function PatientCarePlanPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <PatientCarePlan />
    </div>
  );
}
