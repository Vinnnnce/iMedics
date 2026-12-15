import { NextResponse } from "next/server";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { idempotencyKey, paymentBody } from "@/lib/billing/api";
import { recordPayment } from "@/lib/billing/service";

// POST /api/facility/his/billing/invoices/[id]/payments — record a receipt. Send an Idempotency-Key header
// so a retried request returns the original receipt instead of collecting twice.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const id = parseId((await params).id);
  const body = await parseBody(req, paymentBody);
  const result = await recordPayment(access.facility.id, user.id, { invoiceId: id, ...body, idempotencyKey: idempotencyKey(req) });
  if (!result.replayed) {
    await auditHis(access, "BILLING_PAYMENT_RECORDED", "FacilityInvoice", id, req, {
      patientId: result.invoice.patientId,
      details: { receiptNumber: result.payment.receiptNumber, method: body.method, amount: result.payment.amount.toString() },
    });
  }
  return NextResponse.json({ payment: result.payment, invoice: result.invoice, replayed: result.replayed }, { status: result.replayed ? 200 : 201 });
});
