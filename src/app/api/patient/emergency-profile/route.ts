import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest } from "@/lib/errors";

const updateSchema = z.object({
  bloodGroup: z.string().trim().max(10).nullable().optional(),
  genotype: z.string().trim().max(20).nullable().optional(),
  ecName: z.string().trim().max(160).nullable().optional(),
  ecRelationship: z.string().trim().max(100).nullable().optional(),
  ecPhone: z.string().trim().max(50).nullable().optional(),
  ecAddress: z.string().trim().max(500).nullable().optional(),
  visibility: z.enum(["PRIVATE", "CARE_TEAM", "EMERGENCY_AUTHORITIES"]),
}).refine((value) => Object.keys(value).length > 0, { message: "Nothing to update" });

export const GET = withAuth(["PATIENT"], async (req, { user }) => {
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: {
      id: true,
      bloodGroup: true,
      genotype: true,
      ecName: true,
      ecRelationship: true,
      ecPhone: true,
      ecAddress: true,
      emergencyProfileVisibility: true,
      emergencyProfileUpdatedAt: true,
      medicalHistories: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { allergies: true, medications: true, pastHistory: true },
      },
    },
  });
  if (!patient) return NextResponse.json({ emergencyProfile: null });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_EMERGENCY_PROFILE_VIEWED",
    resourceType: "PatientEmergencyProfile",
    resourceId: patient.id,
    req,
  });
  return NextResponse.json({
    emergencyProfile: {
      bloodGroup: patient.bloodGroup,
      genotype: patient.genotype,
      ecName: patient.ecName,
      ecRelationship: patient.ecRelationship,
      ecPhone: patient.ecPhone,
      ecAddress: patient.ecAddress,
      visibility: patient.emergencyProfileVisibility,
      updatedAt: patient.emergencyProfileUpdatedAt,
      latestHistory: patient.medicalHistories[0] ?? null,
    },
  });
});

export const PATCH = withAuth(["PATIENT"], async (req, { user }) => {
  const body = await parseBody(req, updateSchema);
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) throw badRequest("Complete patient registration before updating your emergency profile");

  const updated = await prisma.patient.update({
    where: { id: patient.id },
    data: {
      ...(body.bloodGroup !== undefined ? { bloodGroup: body.bloodGroup } : {}),
      ...(body.genotype !== undefined ? { genotype: body.genotype } : {}),
      ...(body.ecName !== undefined ? { ecName: body.ecName } : {}),
      ...(body.ecRelationship !== undefined ? { ecRelationship: body.ecRelationship } : {}),
      ...(body.ecPhone !== undefined ? { ecPhone: body.ecPhone } : {}),
      ...(body.ecAddress !== undefined ? { ecAddress: body.ecAddress } : {}),
      emergencyProfileVisibility: body.visibility,
      emergencyProfileUpdatedAt: new Date(),
    },
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_EMERGENCY_PROFILE_UPDATED",
    resourceType: "PatientEmergencyProfile",
    resourceId: patient.id,
    details: { visibility: body.visibility },
    req,
  });
  return NextResponse.json({
    emergencyProfile: {
      bloodGroup: updated.bloodGroup,
      genotype: updated.genotype,
      ecName: updated.ecName,
      ecRelationship: updated.ecRelationship,
      ecPhone: updated.ecPhone,
      ecAddress: updated.ecAddress,
      visibility: updated.emergencyProfileVisibility,
      updatedAt: updated.emergencyProfileUpdatedAt,
    },
  });
});
