import { requirePageRole } from "@/lib/guards";
import { PatientVitals } from "@/components/patient/vitals";

export default async function PatientVitalsPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6">
      <PatientVitals />
    </div>
  );
}
