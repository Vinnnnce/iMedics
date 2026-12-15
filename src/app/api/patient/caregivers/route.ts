import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { notFound } from "@/lib/errors";
import { inviteCaregiver, listGrantsForPatient } from "@/lib/caregiver/service";
import { CAREGIVER_SCOPES } from "@/lib/caregiver/rules";

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  relationship: z.string().trim().min(2).max(40),
  scopes: z.array(z.enum(CAREGIVER_SCOPES as unknown as [string, ...string[]])).min(1),
  days: z.number().int().min(1).max(365),
});

async function ownPatient(userId: string) {
  const patient = await prisma.patient.findFirst({ where: { userId, deletedAt: null }, select: { id: true } });
  if (!patient) throw notFound("Patient record not found");
  return patient;
}

// GET /api/patient/caregivers — the people you share with, what they can see, until when, and the history.
export const GET = withAuth(["PATIENT"], async (_req, { user }) => {
  const patient = await ownPatient(user.id);
  return NextResponse.json({ grants: await listGrantsForPatient(patient.id) });
});

// POST /api/patient/caregivers — invite someone to see chosen sections of your released record, for a limited time.
export const POST = withAuth(["PATIENT"], async (req, { user }) => {
  const patient = await ownPatient(user.id);
  const body = await parseBody(req, inviteSchema);
  const grant = await inviteCaregiver(patient, user, body);
  await writeAudit({
    userId: user.id, actorRole: user.role, patientId: patient.id, action: "CAREGIVER_INVITED", resourceType: "CaregiverGrant", resourceId: grant.id,
    details: { scopes: grant.scopes, expiresAt: grant.expiresAt.toISOString() }, req,
  });
  return NextResponse.json({ grant }, { status: 201 });
});
