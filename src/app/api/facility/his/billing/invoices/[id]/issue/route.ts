import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { issueInvoice } from "@/lib/billing/service";

// POST /api/facility/his/billing/invoices/[id]/issue — freeze the lines, number the invoice, open the receivable.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const id = parseId((await params).id);
  const invoice = await issueInvoice(access.facility.id, user.id, id);
  await auditHis(access, "BILLING_INVOICE_ISSUED", "FacilityInvoice", id, req, {
    patientId: invoice.patientId, details: { invoiceNumber: invoice.invoiceNumber, total: invoice.total.toString() },
  });
  return NextResponse.json({ invoice });
});
