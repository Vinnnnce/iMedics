import { StudyView } from "@/components/imaging/study-view";
import { requirePageRole } from "@/lib/guards";

export default async function StudyPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageRole("PATIENT");
  const { id } = await params;
  return <StudyView studyId={id} backHref="/patient/imaging" />;
}
