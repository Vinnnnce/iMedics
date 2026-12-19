import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { forbidden } from "@/lib/errors";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { assertStaffCanReachPatient, getStaffMembership } from "@/lib/staff-access";
import { writeAudit } from "@/lib/audit";
import { capturePatientConsentSchema, patientConsentActionSchema } from "@/lib/patient-consent";

const querySchema = z.object({
  patientId: z.string().uuid(),
  action: patientConsentActionSchema.optional(),
});

export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_ENCOUNTERS", req);
  const { patientId, action } = parseQuery(req, querySchema);
  const membership = await getStaffMembership(user, access.facility.id);
  await assertStaffCanReachPatient(membership, patientId);
  const consents = await prisma.patientConsentRecord.findMany({
    where: {
      facilityId: access.facility.id,
      patientId,
      ...(action ? { action } : {}),
    },
    orderBy: { capturedAt: "desc" },
    take: 200,
  });
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    facilityId: access.facility.id,
    patientId,
    action: "PATIENT_CONSENTS_LISTED",
    resourceType: "PatientConsent",
    details: { count: consents.length, action: action ?? "ALL" },
    req,
  });
  return NextResponse.json({ consents });
});

export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_ENCOUNTERS", req);
  const body = await parseBody(req, capturePatientConsentSchema.extend({
    patientId: z.string().uuid(),
  }));
  if (body.facilityId !== access.facility.id) throw forbidden("Consent must be captured for the selected facility");
  const membership = await getStaffMembership(user, access.facility.id);
  await assertStaffCanReachPatient(membership, body.patientId);

  const record = await prisma.patientConsentRecord.create({
    data: {
      patientId: body.patientId,
      facilityId: body.facilityId,
      createdById: user.id,
      action: body.action,
      status: "GRANTED",
      legalBasis: body.legalBasis,
      resourceType: body.resourceType,
      resourceId: body.resourceId ?? null,
      scope: body.scope as never,
      version: body.version,
      source: "FACILITY_WITNESSED",
      expiresAt: body.expiresAt ?? null,
    },
  });
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    facilityId: body.facilityId,
    patientId: body.patientId,
    action: "PATIENT_CONSENT_CAPTURED",
    resourceType: "PatientConsent",
    resourceId: record.id,
    details: {
      consentAction: body.action,
      legalBasis: body.legalBasis,
      resourceType: body.resourceType,
      resourceId: body.resourceId ?? null,
      version: body.version,
      source: "FACILITY_WITNESSED",
    },
    req,
  });
  return NextResponse.json({ consent: record }, { status: 201 });
});
