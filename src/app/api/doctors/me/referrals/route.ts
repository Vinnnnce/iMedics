import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { getVerifiedDoctorProfile, findAccessiblePatient } from "@/lib/access";
import { badRequest, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { queueNotification } from "@/lib/notifications/service";

const sendSchema = z.object({
  toDoctorId: z.string().uuid(),
  patientId: z.string().uuid(),
  caseId: z.string().uuid().nullish(),
  note: z.string().trim().min(10, "Add a short reason for the referral").max(2000),
  urgency: z.enum(["ROUTINE", "URGENT", "EMERGENCY"]).default("ROUTINE"),
  requestedResponse: z.string().trim().min(3).max(500).nullish(),
});

const listSchema = z.object({
  direction: z.enum(["incoming", "outgoing"]).default("incoming"),
  status: z.enum(["PENDING", "ACCEPTED", "DECLINED", "FULFILLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// POST /api/doctors/me/referrals — refer one of your patients to another verified doctor.
// The recipient receives only the referral note and patient identifiers; clinical records
// stay scoped until the referral is accepted and the patient joins their care team.
export const POST = withAuth(["DOCTOR"], async (req, { user }) => {
  const input = await parseBody(req, sendSchema);
  const doctor = await getVerifiedDoctorProfile(user);

  if (input.toDoctorId === doctor.id) throw badRequest("Choose a different doctor for the referral");

  const recipient = await prisma.doctorProfile.findFirst({
    where: {
      id: input.toDoctorId,
      verificationStatus: "VERIFIED",
      user: { status: "ACTIVE", deletedAt: null },
    },
    select: { id: true, userId: true },
  });
  if (!recipient) throw notFound("That doctor is not available for referrals");

  // Only a patient in the referring doctor's own care can be referred.
  const patient = await findAccessiblePatient(user, input.patientId, { write: true });

  if (input.caseId) {
    const careCase = await prisma.careCase.findFirst({
      where: { id: input.caseId, patientId: patient.id },
      select: { id: true },
    });
    if (!careCase) throw notFound("Care episode not found for that patient");
  }

  const referral = await prisma.$transaction(async (tx) => {
    const created = await tx.doctorReferral.create({
      data: {
        fromDoctorId: doctor.id,
        toDoctorId: recipient.id,
        patientId: patient.id,
        caseId: input.caseId ?? null,
        note: input.note,
        urgency: input.urgency,
        requestedResponse: input.requestedResponse ?? null,
        status: "PENDING",
      },
      select: { id: true, status: true, createdAt: true },
    });
    await tx.doctorReferralEvent.create({
      data: {
        referralId: created.id,
        status: "PENDING",
        actorId: user.id,
        note: "Referral sent",
      },
    });
    return created;
  });

  await queueNotification(recipient.userId, { kind: "DOCTOR_REFERRAL_RECEIVED", referralId: referral.id });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    action: "DOCTOR_REFERRAL_SENT",
    resourceType: "DoctorReferral",
    resourceId: referral.id,
    details: { toDoctorId: recipient.id, patientId: patient.id, caseId: input.caseId ?? null },
    patientId: patient.id,
    req,
  });

  return NextResponse.json({ referral }, { status: 201 });
});

// GET /api/doctors/me/referrals — referrals sent to me or by me.
export const GET = withAuth(["DOCTOR"], async (req, { user }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const { direction, status, limit } = parseQuery(req, listSchema);

  const referrals = await prisma.doctorReferral.findMany({
    where: {
      ...(direction === "incoming" ? { toDoctorId: doctor.id } : { fromDoctorId: doctor.id }),
      ...(status ? { status } : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    take: limit,
    select: {
      id: true,
      status: true,
      note: true,
      urgency: true,
      requestedResponse: true,
      responseNote: true,
      createdAt: true,
      handledAt: true,
      patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true } },
      case: { select: { id: true, caseNumber: true } },
      fromDoctor: { select: { id: true, specialty: true, user: { select: { name: true } } } },
      toDoctor: { select: { id: true, specialty: true, user: { select: { name: true } } } },
    },
  });

  return NextResponse.json({ referrals, direction });
});
