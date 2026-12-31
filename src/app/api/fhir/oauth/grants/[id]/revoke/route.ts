import { NextResponse } from "next/server";
import { parseId, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { revokeGrant } from "@/lib/fhir/smart/grants";
import { prisma } from "@/lib/prisma";

// POST /api/fhir/oauth/grants/[id]/revoke — the patient withdraws an app's access.
// Stays available with the FHIR API switched off: withdrawing consent must always work.
export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const patient = await prisma.patient.findFirst({ where: { userId: user.id }, select: { id: true } });
  if (!patient || !(await revokeGrant(id, patient.id))) throw notFound("Access not found");
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, action: "FHIR_ACCESS_REVOKED", resourceType: "FhirGrant", resourceId: id, req });
  return NextResponse.json({ revoked: true });
});
