import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PrintDocumentPage from "./page";
import ReceiptPage from "@/app/lab/billing/[id]/receipt/[paymentId]/page";
import { requireHisPage } from "@/lib/his/page";
import { prisma } from "@/lib/prisma";
import { buildDocumentView } from "@/lib/his/documents";
import { assertScopedDocumentAccess } from "@/lib/organization/document-access";
import { writeAudit } from "@/lib/audit";

vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/his/page", () => ({ requireHisPage: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { clinicalDocument: { findFirst: vi.fn() }, facilityInvoicePayment: { findFirst: vi.fn() } } }));
vi.mock("@/lib/his/documents", () => ({ documentInclude: {}, buildDocumentView: vi.fn(), displayValue: (value: unknown) => String(value ?? "—") }));
vi.mock("@/lib/organization/document-access", () => ({ assertScopedDocumentAccess: vi.fn() }));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn() }));

const id = "00000000-0000-0000-0000-000000000001";
const paymentId = "00000000-0000-0000-0000-000000000002";
const user = { id: "u1", role: "PATIENT" };
const facility = { id: "f1", laboratoryName: "Test Facility" };
const doc = { id, facilityId: "f1", patientId: "p1", authorId: "u1", sensitivity: "STANDARD" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireHisPage).mockResolvedValue({ user, facility, can: () => false } as never);
});

it("renders an authorized clinical print view with its audit and document status", async () => {
  vi.mocked(prisma.clinicalDocument.findFirst).mockResolvedValue(doc as never);
  vi.mocked(buildDocumentView).mockResolvedValue({
    watermark: "DRAFT", facility: { name: "Test Facility", logoUrl: null, letterhead: [], address: null, contact: null, footer: null },
    patient: { name: "Test Patient", caseNumber: "C1", dateOfBirth: "2000-01-01", gender: "OTHER" },
    title: "Test report", groupTitle: "Clinical", documentNumber: "DOC-1", revision: 1, templateVersion: 1, statusLabel: "Draft",
    sections: [], signatures: [], missingSignatureLabels: [], author: { name: "Test Author" }, createdAt: "2026-01-01",
    reviewedAt: null, status: "DRAFT", definition: { output: {} },
  } as never);
  const html = renderToStaticMarkup(await PrintDocumentPage({ params: Promise.resolve({ id }) }));
  expect(prisma.clinicalDocument.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id, facilityId: "f1" } }));
  expect(assertScopedDocumentAccess).toHaveBeenCalledWith(user, doc, "PRINT");
  expect(writeAudit).toHaveBeenCalledWith(expect.objectContaining({ facilityId: "f1", patientId: "p1", action: "HIS_DOCUMENT_PRINT_VIEW", resourceId: id }));
  expect(html).toContain("Test report");
  expect(html).toContain("DRAFT");
  expect(html).toContain("No signatures recorded.");
  expect(html).toContain(`/api/facility/his/documents/${id}/pdf`);
  expect(html).toContain("print:hidden");
});

it("does not render a specially protected document for an unauthorized viewer", async () => {
  vi.mocked(prisma.clinicalDocument.findFirst).mockResolvedValue({ ...doc, authorId: "another", sensitivity: "SPECIALLY_PROTECTED" } as never);
  await expect(PrintDocumentPage({ params: Promise.resolve({ id }) })).rejects.toThrow("NOT_FOUND");
  expect(writeAudit).not.toHaveBeenCalled();
  expect(buildDocumentView).not.toHaveBeenCalled();
});

it("renders a facility-scoped receipt and rejects a missing payment", async () => {
  vi.mocked(prisma.facilityInvoicePayment.findFirst).mockResolvedValueOnce({
    receiptNumber: "RCT-1", receivedAt: new Date("2026-01-01"), method: "CASH", reference: null, amount: 25,
    invoice: { invoiceNumber: "INV-1", currency: "NGN", patient: { firstName: "Test", lastName: "Patient", caseNumber: "C1" } },
  } as never).mockResolvedValueOnce(null);
  const props = { params: Promise.resolve({ id, paymentId }) };
  const html = renderToStaticMarkup(await ReceiptPage(props));
  expect(requireHisPage).toHaveBeenCalledWith("TAKE_PAYMENTS");
  expect(prisma.facilityInvoicePayment.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: paymentId, invoiceId: id, facilityId: "f1" } }));
  expect(html).toContain("RCT-1");
  expect(html).toContain("INV-1");
  expect(html).toContain("Print or save as PDF");
  expect(html).toContain("print:hidden");
  await expect(ReceiptPage(props)).rejects.toThrow("NOT_FOUND");
});
