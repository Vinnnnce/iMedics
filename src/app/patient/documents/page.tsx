import { requirePageRole } from "@/lib/guards";
import { PatientRecords } from "@/components/patient/records";

export default async function PatientDocumentsPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 md:px-0">
      <PatientRecords />
    </div>
  );
}
