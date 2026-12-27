import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const schema = z.object({
  note: z.string().trim().max(500).optional(),
});

export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound("Patient record not found");
  const prescriptionId = parseId((await params).id);
  const body = await parseBody(req, schema);

  const prescription = await prisma.prescription.findFirst({
    where: { id: prescriptionId, patientId: patient.id },
    include: { items: { select: { refills: true } } },
  });
  if (!prescription) throw notFound("Prescription not found");
  if (prescription.status !== "ACTIVE") throw conflict("Only an active prescription can be renewed");
  if (prescription.validUntil && prescription.validUntil <= new Date()) throw conflict("This prescription has expired; ask your doctor for a new prescription");
  if (!prescription.items.some((item) => (item.refills ?? 0) > 0)) {
    throw conflict("This prescription does not contain an authorised refill");
  }

  const pending = await prisma.prescriptionRefillRequest.findFirst({
    where: { prescriptionId, patientId: patient.id, status: "PENDING" },
    select: { id: true },
  });
  if (pending) throw conflict("A refill request for this prescription is already pending");

  const request = await prisma.prescriptionRefillRequest.create({
    data: {
      prescriptionId,
      patientId: patient.id,
      requestedById: user.id,
      note: body.note ?? null,
    },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PRESCRIPTION_REFILL_REQUESTED",
    resourceType: "PrescriptionRefillRequest",
    resourceId: request.id,
    details: { prescriptionId },
    req,
  });
  return NextResponse.json({ request }, { status: 201 });
});
