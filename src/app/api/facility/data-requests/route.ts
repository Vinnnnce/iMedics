import { NextResponse } from "next/server";
import { withAuth, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { getStaffMembership, assertStaffCanReachPatient } from "@/lib/staff-access";
import { ApiError, forbidden } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const querySchema = z.object({
  status: z.enum(["PENDING", "IN_REVIEW", "FULFILLED", "DENIED", "CANCELLED"]).optional(),
});

export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_PATIENT_DATA_REQUESTS", req);
  if (!access.permissions.includes("VIEW_PATIENT_DOCUMENTS")) {
    throw forbidden("Viewing patient records is required to review data requests");
  }
  const { status } = parseQuery(req, querySchema);
  const membership = await getStaffMembership(user, access.facility.id);
  const requests = await prisma.patientDataRequest.findMany({
    where: { facilityId: access.facility.id, ...(status ? { status } : {}) },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    take: 100,
    select: {
      id: true, patientId: true, type: true, status: true, details: true, response: true,
      legalBasis: true, consentCapturedAt: true, consentVersion: true,
      createdAt: true, resolvedAt: true, updatedAt: true,
      patient: { select: { caseNumber: true, firstName: true, lastName: true } },
      requester: { select: { id: true, name: true } },
      clinicalDocument: { select: { id: true, documentNumber: true, title: true } },
    },
  });
  const visible = [];
  for (const request of requests) {
    try {
      await assertStaffCanReachPatient(membership, request.patientId);
      visible.push(request);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
    }
  }
  await writeAudit({
    userId: user.id, actorRole: user.role, facilityId: access.facility.id,
    action: "PATIENT_DATA_REQUESTS_LISTED", resourceType: "PatientDataRequest",
    details: { visibleCount: visible.length, status: status ?? "ALL" }, req,
  });
  return NextResponse.json({ requests: visible });
});
