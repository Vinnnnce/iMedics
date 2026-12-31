import { StudyList } from "@/components/imaging/study-list";
import { requirePageRole } from "@/lib/guards";

export default async function ImagingPage() {
  await requirePageRole("PATIENT");
  return <StudyList isDoctor={false} basePath="/patient/imaging" />;
}
