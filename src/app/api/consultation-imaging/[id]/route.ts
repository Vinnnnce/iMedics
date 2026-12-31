import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { presignView } from "@/lib/storage";
import { getStudy } from "@/lib/imaging/patient-studies";
import { DICOM_MIME } from "@/lib/imaging/study-limits";

export const GET = withAuth<{ id: string }>(["PATIENT", "DOCTOR"], async (req, { user, params }) => {
  const study = await getStudy(user, parseId((await params).id));
  const instances = await Promise.all(
    study.images.map(async (image, index) => ({
      id: image.storageKey,
      url: await presignView(image.storageKey, `image-${index + 1}.dcm`),
      mimeType: DICOM_MIME,
      frames: image.frames,
    })),
  );
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: study.patientId, action: "PATIENT_STUDY_VIEWED", resourceType: "patient_studies", resourceId: study.id, req });
  return NextResponse.json({ study: { title: study.title, modality: study.modality, studyDate: study.studyDate, warnings: study.warnings }, instances });
});
