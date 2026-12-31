import type { Patient, User } from "@prisma/client";
import { z } from "zod";
import { visibleToDoctor } from "@/lib/booking";
import { formatClinicDateTime } from "@/lib/format";
import { allergenNames } from "@/lib/his/medication-safety";
import { legacyLabResultIdsForFhir, releasedInvestigationFhirResources } from "@/lib/investigations/records";
import { prisma } from "@/lib/prisma";
import type { AssistantResult } from "./types";

/**
 * Everything the assistant can do. The model only picks a name and arguments from this list; each
 * function reads with the doctor's own access, and none of them changes a record.
 */

export interface ToolContext { user: User; doctorId: string }

interface ScheduleTool<A> { kind: "schedule"; description: string; args: z.ZodType<A>; run: (ctx: ToolContext, args: A) => Promise<AssistantResult> }
interface PatientTool<A> { kind: "patient"; description: string; args: z.ZodType<A>; write?: boolean; run: (ctx: ToolContext, patient: Patient, args: A) => Promise<AssistantResult> }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each entry has its own argument type, validated by its schema
export type AssistantTool = ScheduleTool<any> | PatientTool<any>;

const scheduleTool = <A>(tool: Omit<ScheduleTool<A>, "kind">): ScheduleTool<A> => ({ kind: "schedule", ...tool });
const patientTool = <A>(tool: Omit<PatientTool<A>, "kind">): PatientTool<A> => ({ kind: "patient", ...tool });

export const patientName = (p: Pick<Patient, "firstName" | "lastName">) => `${p.firstName} ${p.lastName}`;

/** The start of a day in Nigeria (UTC+1, no daylight saving). */
export function clinicDayStart(now: Date, offsetDays = 0): Date {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(now);
  return new Date(new Date(`${local}T00:00:00+01:00`).getTime() + offsetDays * 86_400_000);
}

const appointmentInclude = { patient: { select: { firstName: true, lastName: true } } } as const;
const appointmentItem = (a: { scheduledAt: Date; status: string; mode: string; patient: { firstName: string; lastName: string } }) => ({
  primary: patientName(a.patient),
  secondary: `${formatClinicDateTime(a.scheduledAt)} · ${a.mode.toLowerCase()} · ${a.status.replace(/_/g, " ").toLowerCase()}`,
  href: "/doctor/booking-requests",
});

/** Reuse another patient function inside a larger one. */
const runPart = (name: "allergies" | "prescriptions" | "results", ctx: ToolContext, patient: Patient) =>
  (TOOLS[name] as PatientTool<Record<string, never>>).run(ctx, patient, {});

export const TOOLS: Record<string, AssistantTool> = {
  schedule: scheduleTool({
    description: 'My appointments on a day. args: {"day": "today" | "tomorrow"}',
    args: z.object({ day: z.enum(["today", "tomorrow"]).default("today") }),
    run: async ({ doctorId }, { day }) => {
      const offset = day === "today" ? 0 : 1;
      const rows = await prisma.appointment.findMany({
        where: { AND: [{ doctorId, status: { not: "CANCELLED" }, scheduledAt: { gte: clinicDayStart(new Date(), offset), lt: clinicDayStart(new Date(), offset + 1) } }, visibleToDoctor] },
        include: appointmentInclude,
        orderBy: { scheduledAt: "asc" },
        take: 50,
      });
      return { title: `Appointments ${day}`, items: rows.map(appointmentItem) };
    },
  }),

  unfinished_visits: scheduleTool({
    description: "Past visits I have not marked completed. args: {}",
    args: z.object({}),
    run: async ({ doctorId }) => {
      const rows = await prisma.appointment.findMany({
        where: { AND: [{ doctorId, status: { in: ["CONFIRMED", "IN_PROGRESS"] }, scheduledAt: { lt: new Date() } }, visibleToDoctor] },
        include: appointmentInclude,
        orderBy: { scheduledAt: "desc" },
        take: 20,
      });
      return { title: "Visits to finish", items: rows.map(appointmentItem) };
    },
  }),

  allergies: patientTool({
    description: "A patient's recorded allergies. args: {}",
    args: z.object({}),
    run: async (_ctx, patient) => {
      // Every history entry, drafts included: a newer or unfinished entry must never hide an allergy.
      const histories = await prisma.medicalHistory.findMany({ where: { patientId: patient.id }, orderBy: { createdAt: "desc" }, select: { allergies: true }, take: 50 });
      const names = [...new Map(histories.flatMap((h) => allergenNames(h.allergies)).map((name) => [name.toLowerCase(), name])).values()];
      return {
        title: `Allergies: ${patientName(patient)}`,
        note: names.length ? "From all history entries. Confirm with the patient." : "None recorded. This does not mean there are none; confirm with the patient.",
        items: names.map((primary) => ({ primary })),
      };
    },
  }),

  prescriptions: patientTool({
    description: "A patient's active prescriptions on Medic1905. args: {}",
    args: z.object({}),
    run: async (_ctx, patient) => {
      const rows = await prisma.prescription.findMany({ where: { patientId: patient.id, status: "ACTIVE" }, include: { items: true }, orderBy: { issuedAt: "desc" }, take: 20 });
      return {
        title: `Active prescriptions: ${patientName(patient)}`,
        note: "Only prescriptions written on Medic1905. Ask about other medicines.",
        items: rows.flatMap((p) => p.items.map((i) => ({ primary: i.drugName, secondary: [i.dose, i.frequency, i.duration].filter(Boolean).join(" · ") }))),
      };
    },
  }),

  results: patientTool({
    description: "A patient's latest verified test results and reports. args: {}",
    args: z.object({}),
    run: async (_ctx, patient) => {
      const [legacyIds, released] = await Promise.all([legacyLabResultIdsForFhir(patient.id), releasedInvestigationFhirResources(patient.id, "DOCTOR")]);
      const labs = await prisma.labResult.findMany({ where: { patientId: patient.id, status: "VERIFIED", id: { in: legacyIds } }, include: { values: true }, orderBy: { testDate: "desc" }, take: 5 });
      const reports = (released as { resourceType: string; code?: { text?: string }; issued?: string; conclusion?: string }[])
        .filter((r) => r.resourceType === "DiagnosticReport")
        .map((r) => ({ at: r.issued ?? "", primary: r.code?.text ?? "Report", secondary: r.conclusion }));
      const legacy = labs.map((l) => ({
        at: l.testDate.toISOString(),
        primary: l.panelType,
        secondary: l.values.filter((v) => v.flag && v.flag !== "NORMAL").map((v) => `${v.name} ${v.value} ${v.unit ?? ""} (${v.flag!.toLowerCase()})`).join("; ") || undefined,
      }));
      return {
        title: `Latest results: ${patientName(patient)}`,
        note: "Open the full report before making a decision.",
        items: [...reports, ...legacy].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)
          .map(({ at, primary, secondary }) => ({ primary, secondary: [at && formatClinicDateTime(at), secondary].filter(Boolean).join(" · "), href: "/doctor/lab-requests" })),
      };
    },
  }),

  open_chart: patientTool({
    description: "Open a patient's chart. args: {}",
    args: z.object({}),
    run: async (_ctx, patient) => ({
      title: patientName(patient),
      items: [{ primary: "Open chart", secondary: patient.caseNumber, href: `/doctor/workspace/${patient.id}` }],
    }),
  }),

  summary: patientTool({
    description: "A short summary of a patient before I see them. args: {}",
    args: z.object({}),
    run: async (ctx, patient) => {
      const [allergies, medicines, results, visit, next] = await Promise.all([
        runPart("allergies", ctx, patient),
        runPart("prescriptions", ctx, patient),
        runPart("results", ctx, patient),
        prisma.consultation.findFirst({ where: { patientId: patient.id, status: "FINALIZED" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, diagnosis: true, chiefComplaint: true } }),
        prisma.appointment.findFirst({
          where: { AND: [{ patientId: patient.id, doctorId: ctx.doctorId, status: { in: ["CONFIRMED", "IN_PROGRESS"] }, scheduledAt: { gte: clinicDayStart(new Date()) } }, visibleToDoctor] },
          orderBy: { scheduledAt: "asc" },
          select: { scheduledAt: true, reason: true },
        }),
      ]);
      const list = (part: AssistantResult, none: string) => part.items.map((item) => item.primary).join(", ") || none;
      // Results keep their date and abnormal values; names alone would hide them.
      const detailed = results.items.map((item) => (item.secondary ? `${item.primary} (${item.secondary})` : item.primary)).join("; ");
      return {
        title: `Before you see ${patientName(patient)}`,
        note: "Taken from the record as written, without AI. Confirm with the patient.",
        items: [
          { primary: "Next visit", secondary: next ? [formatClinicDateTime(next.scheduledAt), next.reason].filter(Boolean).join(" · ") : "None booked with you" },
          { primary: "Allergies", secondary: list(allergies, "None recorded; confirm") },
          { primary: "Active prescriptions", secondary: list(medicines, "None on Medic1905") },
          { primary: "Latest results", secondary: detailed || "No verified results", href: "/doctor/lab-requests" },
          { primary: "Last consultation", secondary: visit ? [formatClinicDateTime(visit.createdAt), visit.diagnosis ?? visit.chiefComplaint].filter(Boolean).join(" · ") : "None on record" },
          { primary: "Open chart", href: `/doctor/workspace/${patient.id}` },
        ],
      };
    },
  }),

  draft_message: patientTool({
    description: 'Draft a message to a patient for me to check. args: {"message": "the message, using only what I said"}',
    args: z.object({ message: z.string().trim().min(1).max(1000) }),
    write: true,
    run: async (_ctx, patient, { message }) => ({
      title: `Draft message to ${patientName(patient)}`,
      note: "Nothing is sent until you press Send.",
      items: [],
      draft: { patientId: patient.id, patientName: patientName(patient), body: message },
    }),
  }),
};
