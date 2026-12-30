import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { renderRequestFormPdf } from "./request-form";

describe("renderRequestFormPdf", () => {
  it("renders Nigerian-language names without font errors", async () => {
    const bytes = await renderRequestFormPdf({
      orderNumber: "LAB-1",
      authorisedAt: new Date("2026-01-05T09:00:00Z"),
      authorisationStatement: "Electronically authorised.",
      priority: "ROUTINE",
      clinicalIndication: null,
      patient: { name: "Ọlúwáṣẹ́un Adébáyọ̀", caseNumber: "C-1", sex: "female", dateOfBirth: "1 Jan 1990" },
      doctor: { name: "Dr. Chị́ọma", licenseNumber: null },
      items: [{ name: "Full blood count", specimenType: "Blood", bodySite: null, instructions: null }],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
