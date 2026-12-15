import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { searchBillablePatients } from "@/lib/billing/patients";

const querySchema = z.object({ q: z.string().trim().min(2).max(80) });

// GET /api/facility/his/billing/patients?q= — patients already linked to THIS facility (encounter, admission,
// booking, coverage or document), found by name or case number, so an invoice can only be raised for them.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const { q } = parseQuery(req, querySchema);
  const patients = await searchBillablePatients(access.facility.id, q);
  return NextResponse.json({ patients });
});
