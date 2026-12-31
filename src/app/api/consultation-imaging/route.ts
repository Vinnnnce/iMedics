import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { listStudies, registerStudy, resolvePatientId } from "@/lib/imaging/patient-studies";
import { MAX_STUDY_FILES } from "@/lib/imaging/study-limits";

export const maxDuration = 120;

export const GET = withAuth(["PATIENT", "DOCTOR"], async (_req, { user }) => NextResponse.json(await listStudies(user)));

const schema = z.object({
  patientId: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(160),
  keys: z.array(z.string().max(300)).min(1).max(MAX_STUDY_FILES),
});

export const POST = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  const data = await parseBody(req, schema);
  const patientId = await resolvePatientId(user, data.patientId, true);
  const study = await registerStudy(user, patientId, data.title, data.keys);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId, action: "PATIENT_STUDY_UPLOADED", resourceType: "patient_studies", resourceId: study.id, details: { files: data.keys.length }, req });
  return NextResponse.json({ id: study.id, warnings: study.warnings }, { status: 201 });
});
