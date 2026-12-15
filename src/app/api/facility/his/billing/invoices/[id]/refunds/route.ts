import { NextResponse } from "next/server";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { idempotencyKey, refundBody } from "@/lib/billing/api";
import { refundPayment } from "@/lib/billing/service";

// POST /api/facility/his/billing/invoices/[id]/refunds — return money against one receipt.
// Refunds need the finance-level permission, stronger than taking a payment.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_PAYOUTS", req);
  const id = parseId((await params).id);
  const body = await parseBody(req, refundBody);
  const result = await refundPayment(access.facility.id, user.id, { invoiceId: id, ...body, idempotencyKey: idempotencyKey(req) });
  if (!result.replayed) {
    await auditHis(access, "BILLING_REFUND_ISSUED", "FacilityInvoice", id, req, {
      patientId: result.invoice.patientId,
      details: { paymentId: body.paymentId, amount: result.refund.amount.toString(), reason: body.reason },
    });
  }
  return NextResponse.json({ refund: result.refund, invoice: result.invoice, replayed: result.replayed }, { status: result.replayed ? 200 : 201 });
});
