import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { capturePatientConsentSchema } from "@/lib/patient-consent";

export const GET = withAuth(["PATIENT"], async (req, { user }) => {
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) return NextResponse.json({ consents: [] });
  const consents = await prisma.patientConsentRecord.findMany({
    where: { patientId: patient.id },
    orderBy: { capturedAt: "desc" },
    take: 200,
  });
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_CONSENTS_VIEWED",
    resourceType: "PatientConsent",
    details: { count: consents.length },
    req,
  });
  return NextResponse.json({ consents });
});

export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  const body = await parseBody(req, capturePatientConsentSchema);
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw notFound("Patient record not found");

  const now = new Date();
  const record = await prisma.patientConsentRecord.create({
    data: {
      patientId: patient.id,
      facilityId: body.facilityId,
      createdById: user.id,
      action: body.action,
      status: "GRANTED",
      legalBasis: body.legalBasis,
      resourceType: body.resourceType,
      resourceId: body.resourceId ?? null,
      scope: body.scope as never,
      version: body.version,
      source: "PATIENT_PORTAL",
      capturedAt: now,
      expiresAt: body.expiresAt ?? null,
    },
  });
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    facilityId: body.facilityId,
    action: "PATIENT_CONSENT_CAPTURED",
    resourceType: "PatientConsent",
    resourceId: record.id,
    details: {
      consentAction: body.action,
      legalBasis: body.legalBasis,
      resourceType: body.resourceType,
      resourceId: body.resourceId ?? null,
      version: body.version,
    },
    req,
  });
  return NextResponse.json({ consent: record }, { status: 201 });
});

export const PATCH = withAuth(["PATIENT"], async (req, { user }) => {
  const body = await parseBody(req, z.object({
    id: z.string().uuid(),
    reason: z.string().trim().min(5).max(1000),
  }));
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw notFound("Patient record not found");

  const updated = await prisma.patientConsentRecord.updateMany({
    where: { id: body.id, patientId: patient.id, status: "GRANTED", withdrawnAt: null },
    data: { status: "WITHDRAWN", withdrawnAt: new Date(), withdrawalReason: body.reason },
  });
  if (!updated.count) throw notFound("Active consent not found");
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_CONSENT_WITHDRAWN",
    resourceType: "PatientConsent",
    resourceId: body.id,
    details: { reason: body.reason },
    req,
  });
  return NextResponse.json({ success: true });
});
