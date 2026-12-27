import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { queueNotification } from "@/lib/notifications/service";
import { DOCTOR_REFERRAL_ACTION_STATUS, canApplyDoctorReferralAction, type DoctorReferralAction } from "@/lib/doctor-referrals";

const patchSchema = z.object({
  action: z.enum(["ACCEPT", "DECLINE", "FULFILL"]),
  responseNote: z.string().trim().max(1000).nullish(),
});

// PATCH /api/doctors/me/referrals/[id] — the recipient accepts, declines or completes a referral.
// Accepting adds the patient to the recipient's care team so records can be opened through the
// normal patient scope; nothing broader is granted.
export const PATCH = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const doctor = await getVerifiedDoctorProfile(user);
  const body = await parseBody(req, patchSchema);
  const action: DoctorReferralAction = body.action;
  const nextStatus = DOCTOR_REFERRAL_ACTION_STATUS[action];

  const referral = await prisma.doctorReferral.findFirst({
    where: { id, toDoctorId: doctor.id },
    select: { id: true, status: true, patientId: true, fromDoctorId: true, fromDoctor: { select: { userId: true } } },
  });
  if (!referral) throw notFound("Referral not found");
  if (!canApplyDoctorReferralAction(referral.status, action)) {
    throw conflict("That referral has already been handled");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.doctorReferral.updateMany({
      where: { id, toDoctorId: doctor.id, status: referral.status },
      data: { status: nextStatus, handledAt: new Date(), responseNote: body.responseNote ?? null },
    });
    if (result.count !== 1) throw conflict("That referral has already been handled");

    if (nextStatus === "ACCEPTED") {
      await tx.patientAssignment.upsert({
        where: { patientId_doctorId: { patientId: referral.patientId, doctorId: doctor.id } },
        create: { patientId: referral.patientId, doctorId: doctor.id },
        update: { status: "ACTIVE", dischargedAt: null },
      });
    }
    await tx.doctorReferralEvent.create({
      data: {
        referralId: id,
        status: nextStatus,
        actorId: user.id,
        note: body.responseNote ?? null,
      },
    });

    return tx.doctorReferral.findUniqueOrThrow({
      where: { id },
      select: { id: true, status: true, handledAt: true },
    });
  });

  await queueNotification(referral.fromDoctor.userId, { kind: "DOCTOR_REFERRAL_UPDATED", referralId: id });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    action: `DOCTOR_REFERRAL_${nextStatus}`,
    resourceType: "DoctorReferral",
    resourceId: id,
    details: { fromDoctorId: referral.fromDoctorId, patientId: referral.patientId },
    patientId: referral.patientId,
    req,
  });

  return NextResponse.json({ referral: updated });
});
