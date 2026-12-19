import { NextResponse } from "next/server";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { getStaffMembership, assertStaffCanReachPatient } from "@/lib/staff-access";
import { badRequest, conflict, forbidden, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { facilityPatientDataRequestActionSchema } from "@/lib/patient-data-requests";

export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireFacilityAccess(user, "MANAGE_PATIENT_DATA_REQUESTS", req);
  if (!access.permissions.includes("VIEW_PATIENT_DOCUMENTS")) {
    throw forbidden("Viewing patient records is required to review data requests");
  }
  const id = parseId((await params).id);
  const body = await parseBody(req, facilityPatientDataRequestActionSchema);
  const current = await prisma.patientDataRequest.findFirst({
    where: { id, facilityId: access.facility.id },
    select: { id: true, patientId: true, status: true, updatedAt: true, requesterId: true },
  });
  if (!current) throw notFound("Data request not found");

  const membership = await getStaffMembership(user, access.facility.id);
  await assertStaffCanReachPatient(membership, current.patientId);

  const nextStatus = body.action === "START_REVIEW"
    ? "IN_REVIEW"
    : body.action === "FULFILL" ? "FULFILLED" : "DENIED";
  if (body.action === "START_REVIEW" && current.status !== "PENDING") {
    throw conflict("Only a pending request can be moved into review");
  }
  if ((body.action === "FULFILL" || body.action === "DENY") && current.status !== "PENDING" && current.status !== "IN_REVIEW") {
    throw conflict("Only an open request can be resolved");
  }
  if ((body.action === "FULFILL" || body.action === "DENY") && !body.response?.trim()) {
    throw badRequest("Provide the outcome and next steps before closing this request");
  }

  const terminal = nextStatus === "FULFILLED" || nextStatus === "DENIED";
  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.patientDataRequest.updateMany({
      where: { id, facilityId: access.facility.id, status: current.status, updatedAt: current.updatedAt },
      data: {
        status: nextStatus,
        ...(body.response ? { response: body.response } : {}),
        ...(terminal ? { resolvedById: user.id, resolvedAt: new Date() } : {}),
      },
    });
    if (!updated.count) throw conflict("This request just changed; refresh and try again");
    await tx.notification.create({
      data: {
        userId: current.requesterId,
        type: "CLINICAL_DOCUMENT",
        title: "Your patient data request was updated",
        body: terminal
          ? "The facility has responded to your data request. Sign in to view the response."
          : "The facility has started reviewing your data request.",
        href: "/patient/records",
        data: { requestId: id, toast: true },
      },
    });
    return tx.patientDataRequest.findUniqueOrThrow({
      where: { id },
      select: { id: true, status: true, response: true, resolvedAt: true },
    });
  });
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId: current.patientId,
    facilityId: access.facility.id,
    action: `PATIENT_DATA_REQUEST_${nextStatus}`,
    resourceType: "PatientDataRequest",
    resourceId: current.id,
    details: { type: body.action, hasResponse: Boolean(body.response) },
    req,
  });
  return NextResponse.json({ request: result });
});
