import { requirePageRole } from "@/lib/guards";
import { PatientRecords } from "@/components/patient/records";
import { PatientDataRequests } from "@/components/patient/data-requests";
import { PatientConsents } from "@/components/patient/consents";

export default async function PatientRecordsPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <PatientRecords />
      <PatientConsents />
      <PatientDataRequests />
    </div>
  );
}
