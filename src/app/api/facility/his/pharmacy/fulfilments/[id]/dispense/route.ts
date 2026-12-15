import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { dispense } from "@/lib/pharmacy/fulfilment-service";

const bodySchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100_000),
  allowPartial: z.boolean().optional(),
  secondApproverId: z.string().uuid().optional(),
  substitution: z.object({ substituteName: z.string().trim().min(1).max(160), reason: z.string().trim().min(5).max(300) }).optional(),
});

// POST …/fulfilments/[id]/dispense — hand over stock for one item, first-expiry-first-out. Controlled medicines need a
// second pharmacist; a substitute needs a reason; a shortfall is refused unless a partial fill is confirmed.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "REVIEW_MEDICATIONS", req, ["PHARMACY"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, bodySchema);
  const result = await dispense(access.facility.id, user.id, id, body);
  await auditHis(access, "PHARMACY_DISPENSED", "PrescriptionFulfilment", id, req, {
    patientId: result.fulfilment.patientId,
    details: { itemId: body.itemId, dispensed: result.dispensed, shortfall: result.shortfall, substituted: !!body.substitution, secondApprover: body.secondApproverId ?? null },
  });
  return NextResponse.json(result);
});
