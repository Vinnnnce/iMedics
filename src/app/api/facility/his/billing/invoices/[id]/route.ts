import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { reconcileInvoice } from "@/lib/billing/service";

// GET /api/facility/his/billing/invoices/[id] — one invoice with its lines, receipts, refunds and reconciliation.
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const id = parseId((await params).id);
  const invoice = await prisma.facility_invoices.findFirst({
    where: { id, facilityId: access.facility.id },
    include: {
      facility_invoice_lines: { orderBy: { sortOrder: "asc" } },
      facility_invoice_payments: { orderBy: { receivedAt: "asc" } },
      facility_invoice_refunds: { orderBy: { createdAt: "asc" } },
      patients: { select: { id: true, caseNumber: true, firstName: true, lastName: true } },
    },
  });
  if (!invoice) throw notFound("Invoice not found");
  const reconciliation = await reconcileInvoice(access.facility.id, id);
  await auditHis(access, "BILLING_INVOICE_VIEWED", "FacilityInvoice", id, req, { patientId: invoice.patientId });
  return NextResponse.json({ invoice, reconciliation });
});
