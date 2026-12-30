import { PDFDocument } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { notFound } from "@/lib/errors";
import { loadPdfFonts, PAGE_SIZES, Writer } from "@/lib/his/pdf";
import { formatDate } from "@/lib/format";

/** Clinical indication is for the clinician's copy only; patient copies never carry it. */
export type RequestFormAudience = "clinician" | "patient";

export interface RequestForm {
  orderNumber: string;
  authorisedAt: Date;
  authorisationStatement: string | null;
  priority: string;
  clinicalIndication: string | null;
  patient: { name: string; caseNumber: string; sex: string; dateOfBirth: string };
  doctor: { name: string; licenseNumber: string | null };
  items: { name: string; specimenType: string | null; bodySite: string | null; instructions: string | null }[];
}

/** Loads an authorised order's externally performed items. `where` carries the caller's access scope. */
export async function loadRequestForm(where: Prisma.investigation_ordersWhereInput, audience: RequestFormAudience): Promise<RequestForm & { patientId: string }> {
  const order = await prisma.investigation_orders.findFirst({
    where: { AND: [where, { status: { notIn: ["DRAFT", "CANCELLED"] }, authorised_at: { not: null } }] },
    include: {
      patients: { select: { firstName: true, lastName: true, caseNumber: true, gender: true, dateOfBirth: true } },
      users: { select: { name: true, doctorProfile: { select: { licenseNumber: true } } } },
      investigation_order_items: {
        where: { performing_facility_id: null, status: { not: "CANCELLED" } },
        orderBy: { created_at: "asc" },
      },
    },
  });
  if (!order?.authorised_at || order.investigation_order_items.length === 0) throw notFound("No request form is available for this order");

  const { patients: patient, users: doctor } = order;
  return {
    patientId: order.patient_id,
    orderNumber: order.order_number,
    authorisedAt: order.authorised_at,
    authorisationStatement: order.authorisation_statement,
    priority: order.priority,
    clinicalIndication: audience === "clinician" ? order.clinical_indication : null,
    patient: {
      name: `${patient.firstName} ${patient.lastName}`,
      caseNumber: patient.caseNumber,
      sex: patient.gender ?? "Not recorded",
      dateOfBirth: patient.dateOfBirth ? formatDate(patient.dateOfBirth) : "Not recorded",
    },
    doctor: { name: doctor.name ?? "Requesting doctor", licenseNumber: doctor.doctorProfile?.licenseNumber ?? null },
    items: order.investigation_order_items.map((item) => ({
      name: item.name_snapshot,
      specimenType: item.specimen_type,
      bodySite: item.body_site,
      instructions: item.instructions,
    })),
  };
}

export async function renderRequestFormPdf(form: RequestForm): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fonts = await loadPdfFonts();
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  pdf.setTitle(`Test request ${form.orderNumber}`);

  const writer = new Writer(pdf, PAGE_SIZES.A4, regular, bold, (w) => {
    w.text("Medic1905 test request", { size: 16, bold: true });
    w.text(`${form.orderNumber} · ${formatDate(form.authorisedAt)} · Priority: ${form.priority}`, { size: 9 });
    w.rule();
  });
  writer.newPage();
  writer.text(`Patient: ${form.patient.name}`, { bold: true });
  writer.text(`Case number: ${form.patient.caseNumber} · Sex: ${form.patient.sex} · Date of birth: ${form.patient.dateOfBirth}`);
  writer.text(`Requested by: ${form.doctor.name}${form.doctor.licenseNumber ? ` · Licence: ${form.doctor.licenseNumber}` : ""}`);
  if (form.clinicalIndication) {
    writer.gap();
    writer.text("Clinical indication", { bold: true });
    writer.text(form.clinicalIndication);
  }
  writer.gap(10);
  writer.text("Tests requested", { bold: true });
  form.items.forEach((item, index) => {
    writer.text(`${index + 1}. ${item.name}`);
    const detail = [item.specimenType, item.bodySite, item.instructions].filter(Boolean).join(" · ");
    if (detail) writer.text(detail, { size: 9, x: 14 });
  });
  writer.gap(10);
  if (form.authorisationStatement) writer.text(form.authorisationStatement, { size: 9 });
  writer.text("Patient: take this form to a provider of your choice, then upload the result in Medic1905.", { size: 9 });
  return pdf.save();
}

export function requestFormResponse(bytes: Uint8Array, orderNumber: string): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="request-${orderNumber}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
