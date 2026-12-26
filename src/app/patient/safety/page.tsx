import { requirePageRole } from "@/lib/guards";
import { PatientSafety } from "@/components/patient/safety";

export default async function PatientSafetyPage() {
  await requirePageRole("PATIENT");
  return <div className="p-4 sm:p-6"><PatientSafety /></div>;
}
