import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { queueForPharmacy } from "@/lib/pharmacy/fulfilment-service";

const querySchema = z.object({ status: z.enum(["REQUESTED", "VERIFIED", "PARTIALLY_DISPENSED", "DISPENSED", "REJECTED", "CANCELLED"]).optional() });

// GET /api/facility/his/pharmacy/fulfilments — prescriptions patients have sent to this pharmacy (open ones by default).
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "REVIEW_MEDICATIONS", req, ["PHARMACY"]);
  const { status } = parseQuery(req, querySchema);
  return NextResponse.json({ requests: await queueForPharmacy(access.facility.id, status) });
});
