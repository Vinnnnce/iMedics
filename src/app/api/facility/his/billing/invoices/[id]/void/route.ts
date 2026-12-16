import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { forbidden, notFound } from "@/lib/errors";
import { hasPermission, requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { voidBody } from "@/lib/billing/api";
import { voidInvoice } from "@/lib/billing/service";

// POST /api/facility/his/billing/invoices/[id]/void — discard a draft, or cancel an issued invoice
// (the latter needs the finance-level permission, and only once any payments have been refunded).
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const id = parseId((await params).id);
  const { reason } = await parseBody(req, voidBody);
  const current = await prisma.facility_invoices.findFirst({ where: { id, facilityId: access.facility.id }, select: { status: true } });
  if (!current) throw notFound("Invoice not found");
  if (current.status !== "DRAFT" && !hasPermission(access, "MANAGE_PAYOUTS")) throw forbidden("Voiding an issued invoice needs finance approval");
  const invoice = await voidInvoice(access.facility.id, user.id, id, reason);
  await auditHis(access, "BILLING_INVOICE_VOIDED", "FacilityInvoice", id, req, { patientId: invoice.patientId, details: { reason } });
  return NextResponse.json({ invoice });
});
