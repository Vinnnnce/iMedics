import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { rejectFulfilment } from "@/lib/pharmacy/fulfilment-service";

const bodySchema = z.object({ reason: z.string().trim().min(5).max(300) });

// POST …/fulfilments/[id]/reject — decline to fill (nothing may have been dispensed yet). The patient is told why.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "REVIEW_MEDICATIONS", req, ["PHARMACY"]);
  const id = parseId((await params).id);
  const { reason } = await parseBody(req, bodySchema);
  const request = await rejectFulfilment(access.facility.id, id, reason);
  await auditHis(access, "PHARMACY_FULFILMENT_REJECTED", "PrescriptionFulfilment", id, req, { patientId: request.patientId, details: { reason } });
  return NextResponse.json({ request });
});
