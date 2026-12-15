import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { fulfilmentView } from "@/lib/pharmacy/fulfilment-service";

// GET /api/facility/his/pharmacy/fulfilments/[id] — one request: the prescription, safety alerts, stock actually
// dispensed, and who could approve a controlled medicine. This is the ONLY way the pharmacy sees the prescription.
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "REVIEW_MEDICATIONS", req, ["PHARMACY"]);
  const id = parseId((await params).id);
  const view = await fulfilmentView(access.facility.id, id, user.id);
  await auditHis(access, "PHARMACY_FULFILMENT_VIEWED", "PrescriptionFulfilment", id, req, { patientId: view.request.patientId });
  return NextResponse.json(view);
});
