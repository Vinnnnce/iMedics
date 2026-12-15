import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { recordCounselling } from "@/lib/pharmacy/fulfilment-service";

const bodySchema = z.object({ notes: z.string().trim().min(5).max(500), patientAcknowledged: z.boolean() });

// POST …/fulfilments/[id]/counsel — counselling given at handover, and whether the patient acknowledged it.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "REVIEW_MEDICATIONS", req, ["PHARMACY"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, bodySchema);
  const request = await recordCounselling(access.facility.id, user.id, id, body);
  await auditHis(access, "PHARMACY_COUNSELLED", "PrescriptionFulfilment", id, req, { patientId: request.patientId, details: { patientAcknowledged: body.patientAcknowledged, completed: !!request.completedAt } });
  return NextResponse.json({ request });
});
