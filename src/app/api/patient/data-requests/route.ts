import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { patientLinkedToFacility } from "@/lib/staff-access";
import { prisma } from "@/lib/prisma";
import { createPatientDataRequestSchema } from "@/lib/patient-data-requests";

const DISCLOSURE_ACTIONS = [
  "DOCUMENT_SHARED",
  "DOCUMENT_SHARE_REVOKED",
  "DOCUMENT_SHARED_WITH_FACILITY",
  "DOCUMENT_FACILITY_SHARE_REVOKED",
  "DOCUMENT_DOWNLOADED",
  "HIS_DOCUMENT_VIEWED",
  "CLINICAL_DOCUMENT_VIEWED",
  "CLINICAL_DOCUMENT_DOWNLOADED",
  "PATIENT_DOWNLOADED",
  "LAB_RESULT_VIEWED",
  "LAB_RESULT_DOWNLOADED",
  "DIAGNOSTIC_REPORT_VIEWED",
  "DIAGNOSTIC_REPORT_DOWNLOADED",
  "MEDICAL_MEDIA_VIEWED",
  "MEDICAL_MEDIA_DOWNLOADED",
  "CAREGIVER_RECORD_VIEWED",
  "CAREGIVER_DOCUMENT_OPENED",
  "PATIENT_RECORD_VIEWED",
] as const;

function detailString(details: Prisma.JsonValue, key: string): string | null {
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  const value = details[key];
  return typeof value === "string" ? value : null;
}

async function linkedFacilityIds(patientId: string): Promise<string[]> {
  const [encounters, admissions, bookings, orders, coverages, documents] = await Promise.all([
    prisma.encounter.findMany({ where: { patientId }, select: { facilityId: true }, distinct: ["facilityId"] }),
    prisma.admission.findMany({ where: { patientId }, select: { facilityId: true }, distinct: ["facilityId"] }),
    prisma.facilityBooking.findMany({ where: { patientId }, select: { service: { select: { facilityId: true } } } }),
    prisma.labOrder.findMany({ where: { patientId }, select: { performingFacilityId: true, requestingFacilityId: true } }),
    prisma.payerCoverage.findMany({ where: { patientId }, select: { facilityId: true }, distinct: ["facilityId"] }),
    prisma.clinicalDocument.findMany({ where: { patientId, deletedAt: null }, select: { facilityId: true }, distinct: ["facilityId"] }),
  ]);
  return [...new Set([
    ...encounters.map((row) => row.facilityId),
    ...admissions.map((row) => row.facilityId),
    ...bookings.map((row) => row.service.facilityId),
    ...orders.flatMap((row) => [row.performingFacilityId, row.requestingFacilityId]),
    ...coverages.map((row) => row.facilityId),
    ...documents.map((row) => row.facilityId),
  ].filter((id): id is string => Boolean(id)))];
}

export const GET = withAuth(["PATIENT"], async (_req, { user }) => {
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) return NextResponse.json({ requests: [], facilities: [], documents: [], disclosures: [] });

  const [requests, facilityIds, releasedDocuments, disclosureEvents] = await Promise.all([
    prisma.patientDataRequest.findMany({
      where: { patientId: patient.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true, type: true, status: true, details: true, response: true,
        legalBasis: true, consentCapturedAt: true, consentVersion: true,
        createdAt: true, resolvedAt: true,
        facility: { select: { id: true, laboratoryName: true } },
        clinicalDocument: { select: { id: true, documentNumber: true, title: true } },
      },
    }),
    linkedFacilityIds(patient.id),
    prisma.clinicalDocument.findMany({
      where: {
        patientId: patient.id,
        deletedAt: null,
        releasedToPatientAt: { not: null },
        status: { in: ["FINAL", "AMENDED"] },
      },
      orderBy: { finalizedAt: "desc" },
      select: { id: true, facilityId: true, documentNumber: true, title: true },
      take: 200,
    }),
    prisma.auditLog.findMany({
      where: {
        patientId: patient.id,
        action: { in: [...DISCLOSURE_ACTIONS] },
        OR: [
          { action: { in: ["DOCUMENT_SHARED", "DOCUMENT_SHARE_REVOKED", "DOCUMENT_SHARED_WITH_FACILITY", "DOCUMENT_FACILITY_SHARE_REVOKED"] } },
          { action: { notIn: ["DOCUMENT_SHARED", "DOCUMENT_SHARE_REVOKED", "DOCUMENT_SHARED_WITH_FACILITY", "DOCUMENT_FACILITY_SHARE_REVOKED"] }, userId: { not: user.id } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true, action: true, resourceType: true, resourceId: true, details: true,
        actorRole: true, createdAt: true, facilityId: true,
        user: { select: { name: true, role: true } },
      },
    }),
  ]);
  const facilityIdsWithEvents = [...new Set([
    ...facilityIds,
    ...disclosureEvents.map((event) => event.facilityId).filter((id): id is string => Boolean(id)),
    ...disclosureEvents.map((event) => detailString(event.details, "facilityId")).filter((id): id is string => Boolean(id)),
  ])];
  const targetUserIds = [...new Set(disclosureEvents
    .map((event) => detailString(event.details, "withUserId") ?? detailString(event.details, "fromUserId"))
    .filter((id): id is string => Boolean(id)))];
  const patientDocumentIds = [...new Set(disclosureEvents
    .filter((event) => event.resourceType === "PatientDocument")
    .map((event) => event.resourceId)
    .filter((id): id is string => Boolean(id)))];
  const [facilities, targetUsers, patientDocuments] = await Promise.all([
    facilityIdsWithEvents.length
    ? await prisma.labStaffProfile.findMany({
      where: { id: { in: facilityIdsWithEvents } },
      select: { id: true, laboratoryName: true },
      orderBy: { laboratoryName: "asc" },
    })
    : Promise.resolve([]),
    targetUserIds.length
      ? prisma.user.findMany({ where: { id: { in: targetUserIds } }, select: { id: true, name: true, role: true } })
      : Promise.resolve([]),
    patientDocumentIds.length
      ? prisma.patientDocument.findMany({ where: { id: { in: patientDocumentIds }, patientId: patient.id }, select: { id: true, title: true } })
      : Promise.resolve([]),
  ]);
  const facilityNames = new Map(facilities.map((facility) => [facility.id, facility.laboratoryName]));
  const userNames = new Map(targetUsers.map((target) => [target.id, target.name ?? target.role]));
  const documentTitles = new Map(patientDocuments.map((document) => [document.id, document.title]));
  const disclosures = disclosureEvents.map((event) => {
    const userTargetId = detailString(event.details, "withUserId") ?? detailString(event.details, "fromUserId");
    const facilityTargetId = detailString(event.details, "facilityId") ?? event.facilityId;
    const target = userTargetId
      ? userNames.get(userTargetId) ?? "a user"
      : facilityTargetId ? facilityNames.get(facilityTargetId) ?? "a facility" : event.user?.name ?? event.actorRole ?? "authorized staff";
    const description = event.action === "DOCUMENT_SHARED"
      ? `Shared with ${target}`
      : event.action === "DOCUMENT_SHARE_REVOKED"
        ? `Share with ${target} revoked`
        : event.action === "DOCUMENT_SHARED_WITH_FACILITY"
          ? `Shared with ${target}`
          : event.action === "DOCUMENT_FACILITY_SHARE_REVOKED"
            ? `Facility share with ${target} revoked`
            : event.action.includes("DOWNLOADED")
              ? `Downloaded by ${event.user?.name ?? event.user?.role ?? event.actorRole ?? "authorized staff"}`
              : event.action.includes("VIEWED")
                ? `Viewed by ${event.user?.name ?? event.user?.role ?? event.actorRole ?? "authorized staff"}`
                : `Recorded access: ${event.action.replaceAll("_", " ").toLowerCase()}`;
    return {
      id: event.id,
      description,
      documentTitle: event.resourceType === "PatientDocument" && event.resourceId
        ? documentTitles.get(event.resourceId) ?? "Patient document"
        : event.resourceType === "ClinicalDocument" ? "Clinical document" : null,
      occurredAt: event.createdAt,
    };
  });
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId: patient.id,
    action: "PATIENT_DATA_REQUESTS_VIEWED", resourceType: "PatientDataRequest",
    details: { count: requests.length }, req: _req,
  });
  return NextResponse.json({
    requests,
    facilities,
    documents: releasedDocuments.map(({ facilityId, ...document }) => ({ ...document, facilityId })),
    disclosures,
  });
});

export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  const body = await parseBody(req, createPatientDataRequestSchema);
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw notFound("Patient record not found");

  if (!await patientLinkedToFacility(body.facilityId, patient.id)) {
    throw notFound("No patient record is held by that facility");
  }
  if (body.clinicalDocumentId) {
    const document = await prisma.clinicalDocument.findFirst({
      where: {
        id: body.clinicalDocumentId,
        patientId: patient.id,
        facilityId: body.facilityId,
        deletedAt: null,
        releasedToPatientAt: { not: null },
        status: { in: ["FINAL", "AMENDED"] },
      },
      select: { id: true },
    });
    if (!document) throw badRequest("Choose a released document belonging to the selected facility");
  }

  const now = new Date();
  const [staff, owner] = await Promise.all([
    prisma.facilityStaff.findMany({
      where: {
        facilityId: body.facilityId,
        status: "ACTIVE",
        userId: { not: null },
        facilityRole: { in: ["OWNER", "FACILITY_MANAGER", "MEDICAL_RECORDS_OFFICER"] },
        AND: [
          { OR: [{ accessStartsAt: null }, { accessStartsAt: { lte: now } }] },
          { OR: [{ accessExpiresAt: null }, { accessExpiresAt: { gt: now } }] },
        ],
      },
      select: { userId: true },
    }),
    prisma.labStaffProfile.findUnique({ where: { id: body.facilityId }, select: { userId: true } }),
  ]);
  const userIds = [...new Set([
    ...staff.map((member) => member.userId),
    owner?.userId,
  ].filter((id): id is string => Boolean(id)))];
  const request = await prisma.$transaction(async (tx) => {
    const created = await tx.patientDataRequest.create({
      data: {
        patientId: patient.id,
        facilityId: body.facilityId,
        requesterId: user.id,
        type: body.type,
        legalBasis: body.legalBasis,
        consentCapturedAt: body.legalBasis === "CONSENT" ? now : null,
        consentVersion: body.legalBasis === "CONSENT" ? body.consentVersion ?? "patient-data-request-v1" : null,
        details: body.details,
        clinicalDocumentId: body.clinicalDocumentId,
      },
      select: {
        id: true, type: true, status: true, details: true, createdAt: true,
        facility: { select: { id: true, laboratoryName: true } },
        clinicalDocument: { select: { id: true, documentNumber: true, title: true } },
      },
    });
    if (userIds.length) {
      await tx.notification.createMany({
        data: userIds.map((userId) => ({
          userId,
          type: "CLINICAL_DOCUMENT",
          title: "New patient data request",
          body: "A patient has submitted a data request for your facility.",
          href: "/lab/data-requests",
          data: { requestId: created.id, toast: true },
        })),
      });
    }
    return created;
  });
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId: patient.id, facilityId: body.facilityId,
    action: "PATIENT_DATA_REQUEST_CREATED", resourceType: "PatientDataRequest",
    resourceId: request.id,     details: {
      type: body.type,
      legalBasis: body.legalBasis,
      consentCaptured: body.legalBasis === "CONSENT",
      consentVersion: body.legalBasis === "CONSENT" ? body.consentVersion ?? "patient-data-request-v1" : null,
      clinicalDocumentId: body.clinicalDocumentId ?? null,
    }, req,
  });
  return NextResponse.json({ request }, { status: 201 });
});

export const PATCH = withAuth(["PATIENT"], async (req, { user }) => {
  const body = await parseBody(req, z.object({ id: z.string().uuid(), action: z.literal("CANCEL") }));
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw notFound("Patient record not found");

  const current = await prisma.patientDataRequest.findFirst({
    where: { id: body.id, patientId: patient.id },
    select: { id: true, facilityId: true, status: true, updatedAt: true },
  });
  if (!current) throw notFound("Data request not found");
  if (current.status !== "PENDING" && current.status !== "IN_REVIEW") {
    throw conflict("Only an open request can be cancelled");
  }
  const result = await prisma.patientDataRequest.updateMany({
    where: { id: current.id, patientId: patient.id, status: current.status, updatedAt: current.updatedAt },
    data: { status: "CANCELLED", resolvedAt: new Date() },
  });
  if (!result.count) throw conflict("This request just changed; refresh and try again");

  await writeAudit({
    userId: user.id, actorRole: user.role, patientId: patient.id, facilityId: current.facilityId,
    action: "PATIENT_DATA_REQUEST_CANCELLED", resourceType: "PatientDataRequest",
    resourceId: current.id, req,
  });
  return NextResponse.json({ success: true, status: "CANCELLED" });
});
