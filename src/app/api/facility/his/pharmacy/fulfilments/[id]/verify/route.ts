import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { verifyFulfilment } from "@/lib/pharmacy/fulfilment-service";

const bodySchema = z.object({
  notes: z.string().trim().max(500).optional(),
  acknowledgeAlerts: z.boolean().optional(),
  acknowledgementNote: z.string().trim().max(300).optional(),
});

// POST …/fulfilments/[id]/verify — the pharmacist's clinical check. Alerts must be acknowledged with a reason.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "REVIEW_MEDICATIONS", req, ["PHARMACY"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, bodySchema);
  const request = await verifyFulfilment(access.facility.id, user.id, id, body);
  await auditHis(access, "PHARMACY_FULFILMENT_VERIFIED", "PrescriptionFulfilment", id, req, { patientId: request.patientId, details: { alertsAcknowledged: !!body.acknowledgeAlerts } });
  return NextResponse.json({ request });
});
