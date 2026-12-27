import { NextResponse } from "next/server";
import { z } from "zod";
import type { LabCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, conflict } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { computePatientLabFlag } from "@/lib/patient-lab-intake";
import { queueNotification } from "@/lib/notifications/service";

const categories = ["BLOOD", "URINE", "STOOL", "SWAB", "XRAY", "CT", "ULTRASOUND", "MRI", "OTHER"] as const;

const labValueSchema = z.object({
  code: z.string().trim().min(1).max(50).optional(),
  name: z.string().trim().min(1).max(200),
  value: z.string().trim().min(1).max(100),
  unit: z.string().trim().max(50).optional(),
  refLow: z.union([z.number().finite(), z.string().trim().max(50)]).optional(),
  refHigh: z.union([z.number().finite(), z.string().trim().max(50)]).optional(),
});

const createSchema = z.object({
  panelType: z.string().trim().min(1).max(100),
  analysisCategoryKey: z.string().trim().min(1).max(100),
  category: z.enum(categories).default("OTHER"),
  testDate: z.string().refine((value) => !Number.isNaN(Date.parse(value)), "Invalid test date"),
  labName: z.string().trim().max(200).optional(),
  values: z.array(labValueSchema).min(1).max(200),
});

function numericValue(value: number | string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  const data = await parseBody(req, createSchema);
  const analysisCategory = await prisma.investigation_categories.findFirst({
    where: { key: data.analysisCategoryKey, domain: "LABORATORY", is_active: true },
    select: { key: true, name: true },
  });
  if (!analysisCategory) throw badRequest("Choose a valid Laboratory Analysis category");

  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw badRequest("Complete patient registration before uploading results");

  const testDate = new Date(data.testDate);
  if (testDate > new Date()) throw badRequest("Test date cannot be in the future");

  const duplicate = await prisma.labResult.findFirst({
    where: {
      patientId: patient.id,
      testDate,
      panelType: data.panelType,
      labName: data.labName ?? null,
      status: { not: "REJECTED" },
    },
    select: { id: true },
  });
  if (duplicate) throw conflict("A result with the same panel, laboratory and test date already exists");

  const result = await prisma.labResult.create({
    data: {
      patientId: patient.id,
      panelType: data.panelType,
      category: data.category as LabCategory,
      analysisCategoryKey: analysisCategory.key,
      analysisCategoryName: analysisCategory.name,
      testDate,
      labName: data.labName || null,
      status: "PENDING",
      uploadedById: user.id,
      values: {
        create: data.values.map((row) => {
          const numeric = numericValue(row.value);
          const low = numericValue(row.refLow);
          const high = numericValue(row.refHigh);
          return {
            code: row.code || row.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 50),
            name: row.name,
            value: row.value,
            numericValue: numeric,
            unit: row.unit || null,
            refLow: low,
            refHigh: high,
            flag: computePatientLabFlag(numeric, low, high),
          };
        }),
      },
    },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_LAB_RESULT_UPLOADED",
    resourceType: "LabResult",
    resourceId: result.id,
    details: { values: data.values.length, category: data.category, analysisCategoryKey: analysisCategory.key },
    req,
  });

  const assignments = await prisma.patientAssignment.findMany({
    where: { patientId: patient.id, status: "ACTIVE" },
    select: { doctor: { select: { userId: true } } },
  });
  await Promise.all(
    assignments.map(({ doctor }) =>
      queueNotification(doctor.userId, {
        kind: "PATIENT_RECORD_UPLOADED",
        recordId: result.id,
        recordType: "LAB",
      }),
    ),
  );

  return NextResponse.json({ labResultId: result.id }, { status: 201 });
});
