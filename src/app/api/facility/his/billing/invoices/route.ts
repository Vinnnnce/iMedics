import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { assertPatientLinked, requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { newInvoiceBody } from "@/lib/billing/api";
import { createDraftInvoice } from "@/lib/billing/service";

const listSchema = z.object({
  status: z.enum(["DRAFT", "ISSUED", "PARTIALLY_PAID", "PAID", "VOID", "OUTSTANDING"]).optional(),
  patientId: z.string().uuid().optional(),
});

// GET /api/facility/his/billing/invoices — this facility's invoices, newest first.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const q = parseQuery(req, listSchema);
  const invoices = await prisma.facility_invoices.findMany({
    where: {
      facilityId: access.facility.id,
      ...(q.patientId ? { patientId: q.patientId } : {}),
      ...(q.status === "OUTSTANDING" ? { status: { in: ["ISSUED", "PARTIALLY_PAID"] } } : q.status ? { status: q.status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true, invoiceNumber: true, status: true, currency: true, total: true, amountPaid: true, amountRefunded: true,
      issuedAt: true, dueAt: true, createdAt: true,
      patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true } },
    },
  });
  return NextResponse.json({ invoices });
});

// POST /api/facility/his/billing/invoices — draft an invoice for a patient of this facility.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "TAKE_PAYMENTS", req);
  const body = await parseBody(req, newInvoiceBody);
  await assertPatientLinked(access.facility.id, body.patientId);
  const invoice = await createDraftInvoice(access.facility.id, user.id, body);
  await auditHis(access, "BILLING_INVOICE_DRAFTED", "FacilityInvoice", invoice.id, req, {
    patientId: body.patientId, details: { lines: body.lines.length, total: invoice.total.toString() },
  });
  return NextResponse.json({ invoice }, { status: 201 });
});
