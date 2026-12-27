import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

const vitalSchema = z.object({
  type: z.enum(["BLOOD_PRESSURE", "PULSE", "TEMPERATURE", "OXYGEN_SATURATION", "WEIGHT", "BLOOD_GLUCOSE"]),
  value: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(20),
  recordedAt: z.coerce.date(),
  source: z.enum(["PATIENT_ENTERED", "CONNECTED_DEVICE", "CLINICIAN_ENTERED"]),
});

export const GET = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  if (user.role === "PATIENT") {
    const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
    if (!patient) return NextResponse.json({ vitals: [] });
    const vitals = await prisma.patientVital.findMany({ where: { patientId: patient.id }, orderBy: { recordedAt: "desc" }, take: 365 });
    return NextResponse.json({ vitals });
  }
  return NextResponse.json({ error: "patientId is required" }, { status: 400 });
});

export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  const body = await parseBody(req, vitalSchema);
  if (body.recordedAt > new Date()) throw badRequest("Recorded time cannot be in the future");
  const patient = await prisma.patient.findFirst({ where: { userId: user.id, deletedAt: null }, select: { id: true } });
  if (!patient) throw badRequest("Complete patient registration before recording vitals");
  if (body.source !== "PATIENT_ENTERED") throw badRequest("Patient self-recorded vitals must use PATIENT_ENTERED");

  const vital = await prisma.patientVital.create({
    data: {
      patientId: patient.id,
      type: body.type,
      value: body.value,
      unit: body.unit,
      recordedAt: body.recordedAt,
      source: body.source,
      recordedById: user.id,
    },
  });
  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_VITAL_RECORDED",
    resourceType: "PatientVital",
    resourceId: vital.id,
    req,
  });
  return NextResponse.json({ vital }, { status: 201 });
});
