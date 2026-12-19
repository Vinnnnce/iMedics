import { requireHisPage } from "@/lib/his/page";
import { FacilityDataRequests } from "@/components/facility/data-requests";

export default async function FacilityDataRequestsPage() {
  await requireHisPage("MANAGE_PATIENT_DATA_REQUESTS", ["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"]);
  return <div className="mx-auto max-w-5xl px-4 md:px-0"><FacilityDataRequests /></div>;
}
