import { NextResponse } from "next/server";
import { z } from "zod";
import { PDFDocument, rgb } from "pdf-lib";
import { withAuth, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { loadRegister } from "@/lib/census/register";
import { loadPdfFonts } from "@/lib/his/pdf";
import { writeAudit } from "@/lib/audit";

const querySchema = z.object({
  format: z.enum(["csv", "xlsx", "pdf"]).default("csv"),
  status: z.enum(["ACTIVE", "DISCHARGED", "TRANSFERRED", "CANCELLED", "ALL"]).default("ACTIVE"),
  departmentId: z.string().uuid().optional(),
  subdepartmentId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().trim().max(120).optional(),
});

const date = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
const csvCell = (value: unknown) => {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// GET /api/facility/census/export — facility/department/ward register in CSV,
// Excel-compatible XML or a landscape PDF. Every export is audited.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "REGISTER_PATIENTS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const q = parseQuery(req, querySchema);
  const rows = await loadRegister(access.facility.id, { ...q, limit: 5000 });
  const facilityName = access.facility.laboratoryName ?? "Facility";
  const period = `${q.from ? date(q.from) : "earliest"} to ${q.to ? date(q.to) : date(new Date())}`;
  const headings = [
    "No.", "Patient", "Case file no.", "Ward / bed", "Admission date", "Discharge date",
    "Diagnosis", "Department", "Manipulations",
  ];
  const cells = rows.map((r, i) => [
    i + 1,
    `${r.patient.firstName} ${r.patient.lastName}`,
    r.patient.caseNumber,
    `${r.wardName ?? ""}${r.bedLabel ? ` / ${r.bedLabel}` : ""}`,
    date(r.admissionDate),
    date(r.dischargeDate),
    r.workingDiagnosis ?? r.diagnosisName ?? "",
    r.department ?? "",
    r.manipulations.map((m) => m.name).join("; "),
  ]);

  await writeAudit({
    userId: user.id, actorRole: user.role, action: "CENSUS_EXPORTED", resourceType: "Admission",
    facilityId: access.facility.id, details: { format: q.format, rows: rows.length, status: q.status, departmentId: q.departmentId ?? null }, req,
  });

  if (q.format === "csv") {
    const body = [headings, ...cells].map((line) => line.map(csvCell).join(",")).join("\r\n");
    return new NextResponse("\uFEFF" + body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="patient-register-${stamp()}.csv"`,
      },
    });
  }

  if (q.format === "xlsx") {
    // SpreadsheetML 2003: opens natively in Excel without adding a dependency.
    const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const table = [headings, ...cells].map((line) =>
      `<Row>${line.map((v) => `<Cell><Data ss:Type="${typeof v === "number" ? "Number" : "String"}">${esc(v)}</Data></Cell>`).join("")}</Row>`,
    ).join("");
    const xml = `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Worksheet ss:Name="Patient register"><Table>${table}</Table></Worksheet></Workbook>`;
    return new NextResponse(xml, {
      headers: {
        "Content-Type": "application/vnd.ms-excel; charset=utf-8",
        "Content-Disposition": `attachment; filename="patient-register-${stamp()}.xls"`,
      },
    });
  }

  const pdf = await PDFDocument.create();
  pdf.registerFontkit((await import("@pdf-lib/fontkit")).default);
  const fonts = await loadPdfFonts();
  const font = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  const [W, H] = [841.89, 595.28];
  const margin = 32;
  const widths = [26, 132, 88, 100, 66, 66, 150, 96, 74];
  const line = rgb(0.82, 0.85, 0.88);

  const truncate = (text: string, width: number, size = 7.5) => {
    if (font.widthOfTextAtSize(text, size) <= width) return text;
    let out = text;
    while (out.length > 1 && font.widthOfTextAtSize(out + "…", size) > width) out = out.slice(0, -1);
    return out + "…";
  };

  let page = pdf.addPage([W, H]);
  let y = H - margin;
  const drawHeader = () => {
    page.drawText(facilityName, { x: margin, y: y - 14, size: 13, font: bold, color: rgb(0.1, 0.12, 0.15) });
    page.drawText("Patient register and census", { x: margin, y: y - 28, size: 9, font, color: rgb(0.35, 0.38, 0.42) });
    page.drawText(`Period: ${period}`, { x: margin + 330, y: y - 14, size: 8, font });
    page.drawText(`Generated: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, { x: margin + 330, y: y - 26, size: 8, font });
    page.drawText(`Generated by: ${user.name ?? user.email ?? "Authorised staff"}`, { x: margin + 330, y: y - 38, size: 8, font });
    page.drawText(`Status: ${q.status} · Records: ${rows.length}`, { x: margin, y: y - 42, size: 8, font });
    y -= 62;
    let x = margin;
    headings.forEach((h, i) => {
      page.drawText(h, { x, y, size: 7.5, font: bold });
      x += widths[i];
    });
    page.drawLine({ start: { x: margin, y: y - 4 }, end: { x: W - margin, y: y - 4 }, thickness: 0.7, color: line });
    y -= 16;
  };
  drawHeader();
  for (const [index, row] of cells.entries()) {
    if (y < margin + 28) {
      page = pdf.addPage([W, H]);
      y = H - margin;
      drawHeader();
    }
    if (index % 2 === 1) page.drawRectangle({ x: margin - 2, y: y - 3, width: W - margin * 2 + 4, height: 12, color: rgb(0.97, 0.98, 0.99) });
    let x = margin;
    row.forEach((value, i) => {
      page.drawText(truncate(String(value), widths[i] - 6), { x, y, size: 7.5, font });
      x += widths[i];
    });
    y -= 13;
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - margin - 60, y: 18, size: 7.5, font });
    p.drawText("Confidential patient information — handle per facility policy", { x: margin, y: 18, size: 7, font, color: rgb(0.45, 0.47, 0.5) });
  });
  const bytes = await pdf.save();
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="patient-register-${stamp()}.pdf"`,
    },
  });
});

// Silence unused import when tree-shaken in some node targets.
