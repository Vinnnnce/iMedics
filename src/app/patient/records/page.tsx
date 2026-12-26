import { requirePageRole } from "@/lib/guards";
import { PatientRecords } from "@/components/patient/records";
import { PatientDataRequests } from "@/components/patient/data-requests";
import { PatientConsents } from "@/components/patient/consents";

export default async function PatientRecordsPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 sm:p-6">
      <PatientRecords />
      <PatientConsents />
      <PatientDataRequests />
    </div>
  );
}
