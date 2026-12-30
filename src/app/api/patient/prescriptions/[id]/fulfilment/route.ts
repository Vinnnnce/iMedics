import { NextResponse } from "next/server";
import { z } from "zod";
import { assertFacilityServicesEnabled } from "@/lib/availability";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { requestFulfilment } from "@/lib/pharmacy/fulfilment-service";
import { FULFILMENT_STATUS_LABEL } from "@/lib/pharmacy/fulfilment";

const bodySchema = z.object({ pharmacyId: z.string().uuid() });

async function ownPatient(userId: string) {
  const patient = await prisma.patient.findFirst({ where: { userId, deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound("Patient record not found");
  return patient;
}

// GET — where each of your prescriptions has been sent and how far the pharmacy has got.
export const GET = withAuth<{ id: string }>(["PATIENT"], async (_req, { user, params }) => {
  const patient = await ownPatient(user.id);
  const prescriptionId = parseId((await params).id);
  const requests = await prisma.prescriptionFulfilment.findMany({
    where: { prescriptionId, patientId: patient.id },
    orderBy: { requestedAt: "desc" },
    select: {
      id: true, status: true, requestedAt: true, rejectedReason: true, completedAt: true,
      facility: { select: { laboratoryName: true } },
      items: { select: { drugName: true, quantityPrescribed: true, quantityDispensed: true, substitutedWith: true } },
    },
  });
  return NextResponse.json({ requests: requests.map((r) => ({ ...r, statusLabel: FULFILMENT_STATUS_LABEL[r.status] })) });
});

// POST — send this prescription to a verified pharmacy. Only that pharmacy, and only this prescription, becomes visible to it.
export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  assertFacilityServicesEnabled();
  const patient = await ownPatient(user.id);
  const prescriptionId = parseId((await params).id);
  const { pharmacyId } = await parseBody(req, bodySchema);
  const request = await requestFulfilment(patient, user.id, prescriptionId, pharmacyId);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, action: "PRESCRIPTION_SENT_TO_PHARMACY", resourceType: "PrescriptionFulfilment", resourceId: request.id, details: { pharmacyId, prescriptionId }, req });
  return NextResponse.json({ request }, { status: 201 });
});
