import { StudyList } from "@/components/imaging/study-list";
import { requirePageRole } from "@/lib/guards";

export default async function ImagingPage() {
  await requirePageRole("DOCTOR");
  return <StudyList isDoctor={true} basePath="/doctor/imaging" />;
}
