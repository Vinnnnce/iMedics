import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { cancelFulfilment } from "@/lib/pharmacy/fulfilment-service";

// POST — withdraw a request the pharmacy has not started on.
export const POST = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound("Patient record not found");
  const id = parseId((await params).id);
  const request = await cancelFulfilment(patient, id);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: patient.id, action: "PHARMACY_REQUEST_CANCELLED", resourceType: "PrescriptionFulfilment", resourceId: id, req });
  return NextResponse.json({ request });
});
