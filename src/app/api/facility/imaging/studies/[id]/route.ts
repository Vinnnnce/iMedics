import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { canAccessStudy } from "@/lib/imaging/service";

// GET /api/facility/imaging/studies/[id] — study metadata with series/instances for the viewer. Every open is logged.
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "VIEW_PATIENT_DOCUMENTS", req);
  const id = parseId((await params).id);
  const study = await prisma.diagnosticStudy.findUnique({
    where: { id },
    include: {
      patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true, dateOfBirth: true, gender: true } },
      series: { orderBy: { seriesNumber: "asc" }, include: { instances: { orderBy: { instanceNumber: "asc" }, select: { id: true, sopInstanceUid: true, instanceNumber: true, frames: true, rows: true, columns: true, transferSyntax: true, sizeBytes: true, sha256: true, mimeType: true } } } },
    },
  });
  // Same response for "missing" and "not yours": a study id never reveals another facility's data.
  if (!study || !canAccessStudy(study, access.facility.id)) throw notFound("Study not found");
  await prisma.studyAccessLog.create({ data: { studyId: id, actorId: user.id, action: "VIEW" } });
  return NextResponse.json({ study });
});
