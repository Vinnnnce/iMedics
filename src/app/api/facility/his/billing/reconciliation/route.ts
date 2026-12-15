import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { reconcileFacilityCash } from "@/lib/billing/service";
import { fromMinor } from "@/lib/billing/money";

const querySchema = z.object({ from: z.coerce.date(), to: z.coerce.date() });

// GET /api/facility/his/billing/reconciliation?from=&to= — cash received, refunded and net for a period,
// proven against the append-only ledger.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "VIEW_REVENUE", req);
  const { from, to } = parseQuery(req, querySchema);
  if (to <= from) throw badRequest("The end of the period must be after its start");
  const r = await reconcileFacilityCash(access.facility.id, from, to);
  return NextResponse.json({
    from, to, balanced: r.balanced,
    received: fromMinor(r.received), refunded: fromMinor(r.refunded), netCash: fromMinor(r.netCash), ledgerCash: fromMinor(r.ledgerCash),
  });
});
