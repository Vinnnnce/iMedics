import { requirePageRole } from "@/lib/guards";
import { PatientEmergencyProfile } from "@/components/patient/emergency-profile";

export default async function PatientEmergencyProfilePage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <PatientEmergencyProfile />
    </div>
  );
}
