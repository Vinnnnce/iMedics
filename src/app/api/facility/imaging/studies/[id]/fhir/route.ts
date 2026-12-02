import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { canAccessStudy } from "@/lib/imaging/service";
import { toFhirImagingStudy } from "@/lib/imaging/fhir";

// GET /api/facility/imaging/studies/[id]/fhir — the study as a FHIR R4 ImagingStudy (identifiers and counts only).
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "VIEW_PATIENT_DOCUMENTS", req);
  const id = parseId((await params).id);
  const study = await prisma.diagnosticStudy.findUnique({ where: { id }, include: { series: { include: { instances: { select: { sopInstanceUid: true, instanceNumber: true } } } } } });
  if (!study || !canAccessStudy(study, access.facility.id)) throw notFound("Study not found");
  await prisma.studyAccessLog.create({ data: { studyId: id, actorId: user.id, action: "EXPORT_FHIR" } });
  return NextResponse.json(toFhirImagingStudy(study), { headers: { "Content-Type": "application/fhir+json" } });
});
