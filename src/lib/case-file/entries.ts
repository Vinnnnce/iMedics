import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/format";
import type { CaseFileEntry } from "@/components/case-file/case-file-explorer";
import { classifyCaseFileDocument } from "./folders";

/**
 * The released part of a patient's case file, as one list of entries (blueprint §5).
 *
 * This is the single source for BOTH the patient's own case-file page and any scoped caregiver view, so
 * the two can never drift ("the same underlying record must power both experiences"). Only released,
 * approved or verified items are ever queried: drafts, blank forms, internal templates and unreleased
 * clinical documents cannot appear here.
 */
export async function loadReleasedEntries(patientId: string): Promise<CaseFileEntry[]> {
  const [documents, patientDocuments, labResults, consultations, prescriptions, media, referrals] = await Promise.all([
    // Released hospital documents only (FINAL or AMENDED, released to patient).
    prisma.clinicalDocument.findMany({ take: 200,
      where: { patientId: patientId, releasedToPatientAt: { not: null }, status: { in: ["FINAL", "AMENDED"] } },
      orderBy: { finalizedAt: "desc" },
      select: {
        id: true, documentNumber: true, title: true, groupCode: true, department: true, status: true,
        finalizedAt: true, createdAt: true,
        author: { select: { name: true } },
        encounter: { select: { id: true } },
      },
    }),
    prisma.patientDocument.findMany({
      take: 200,
      where: {
        patientId,
        deletedAt: null,
        verifiedAt: { not: null },
        category: { in: ["LAB_REPORT", "DIAGNOSTIC_REPORT", "IMAGING_REPORT"] },
      },
      orderBy: { verifiedAt: "desc" },
      select: {
        id: true,
        title: true,
        category: true,
        issuingFacility: true,
        issuedOn: true,
        createdAt: true,
        verifiedAt: true,
      },
    }),
    prisma.labResult.findMany({ take: 200,
      where: { patientId: patientId, status: "VERIFIED" },
      orderBy: { testDate: "desc" },
      select: { id: true, panelType: true, status: true, testDate: true, createdAt: true, labName: true },
    }),
    prisma.consultation.findMany({ take: 200,
      where: { patientId: patientId, status: "FINALIZED" },
      orderBy: { createdAt: "desc" },
      select: { id: true, chiefComplaint: true, createdAt: true, doctor: { select: { user: { select: { name: true } } } } },
    }),
    prisma.prescription.findMany({ take: 200,
      where: { patientId: patientId, status: { in: ["ACTIVE", "EXPIRED"] } },
      orderBy: { issuedAt: "desc" },
      select: { id: true, status: true, issuedAt: true, doctor: { select: { user: { select: { name: true } } } } },
    }),
    prisma.medicalMedia.findMany({ take: 200,
      where: { patientId: patientId, releasedToPatientAt: { not: null }, deletedAt: null, reportStatus: { in: ["VERIFIED", "AMENDED"] }, scanStatus: { not: "INFECTED" } },
      orderBy: { examinationAt: "desc" },
      select: { id: true, category: true, examinationType: true, examinationAt: true, reportStatus: true, facility: { select: { laboratoryName: true } } },
    }),
    prisma.facilityReferral.findMany({ take: 100,
      where: { patientId: patientId, status: { in: ["ACCEPTED", "FULFILLED"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, createdAt: true, facility: { select: { laboratoryName: true } } },
    }),
  ]);

  return [

    ...documents.map((d): CaseFileEntry => ({
      id: d.id,
      kind: "document",
      title: d.title,
      folder: classifyCaseFileDocument(d.groupCode, d.title),
      statusLabel: d.status === "AMENDED" ? "Amended" : "Final",
      statusTone: d.status === "AMENDED" ? "amended" : "final",
      author: d.author?.name,
      department: d.department ?? undefined,
      encounter: d.encounter ? d.encounter.id.slice(0, 8) : undefined,
      date: (d.finalizedAt ?? d.createdAt).toISOString(),
      href: `/patient/documents/${d.id}`,
      pdfHref: `/api/patient/clinical-documents/${d.id}/pdf`,
    })),
    ...patientDocuments.map((d): CaseFileEntry => ({
      id: d.id,
      kind: "document",
      title: d.title,
      folder: d.category === "LAB_REPORT" ? "laboratory" : "radiology",
      statusLabel: "Clinician verified",
      statusTone: "final",
      department: d.issuingFacility ?? undefined,
      date: (d.verifiedAt ?? d.issuedOn ?? d.createdAt).toISOString(),
      href: d.category === "LAB_REPORT" ? "/patient/results" : "/patient/diagnostics",
      pdfHref: `/api/patient/documents/${d.id}?download=1`,
    })),
    ...labResults.map((r): CaseFileEntry => ({
      id: r.id,
      kind: "lab",
      title: r.panelType,
      folder: "laboratory",
      statusLabel: "Verified",
      statusTone: "final",
      author: r.labName ?? "Laboratory",
      date: (r.testDate ?? r.createdAt).toISOString(),
      href: "/patient/results",
    })),
    ...consultations.map((c): CaseFileEntry => ({
      id: c.id,
      kind: "consultation",
      title: c.chiefComplaint || "Consultation report",
      folder: "assessments",
      statusLabel: "Finalised",
      statusTone: "final",
      author: c.doctor.user.name,
      date: c.createdAt.toISOString(),
      href: "/patient/records",
    })),
    ...prescriptions.map((p): CaseFileEntry => ({
      id: p.id,
      kind: "prescription",
      title: `Prescription — ${formatDate(p.issuedAt)}`,
      folder: "other",
      statusLabel: p.status === "ACTIVE" ? "Active" : "Expired",
      statusTone: "final",
      author: p.doctor.user.name,
      date: p.issuedAt.toISOString(),
      href: "/patient/prescriptions",
    })),
    ...media.map((m): CaseFileEntry => ({
      id: m.id,
      kind: "media",
      title: m.examinationType,
      folder: "radiology",
      statusLabel: m.reportStatus === "AMENDED" ? "Amended" : "Verified",
      statusTone: m.reportStatus === "AMENDED" ? "amended" : "final",
      department: m.facility.laboratoryName ?? "Diagnostic centre",
      date: (m.examinationAt ?? new Date()).toISOString(),
      href: "/patient/case-reports?tab=documents",
    })),
    ...referrals.map((r): CaseFileEntry => ({
      id: r.id,
      kind: "referral",
      title: `Referral — ${r.facility.laboratoryName ?? "Facility"}`,
      folder: "admissions",
      statusLabel: r.status === "FULFILLED" ? "Fulfilled" : "Approved",
      statusTone: "final",
      date: r.createdAt.toISOString(),
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
