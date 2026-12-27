import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { requireFacilityAccess, assertSameFacility } from "@/lib/facility-auth";
import { queueNotification } from "@/lib/notifications/service";
import { conflict } from "@/lib/errors";

const patchSchema = z.object({ status: z.enum(["ACCEPTED", "DECLINED", "FULFILLED"]) });

// PATCH /api/facility/referrals/[id] — accept, decline or fulfil a referral.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const id = parseId((await params).id);
  const access = await requireFacilityAccess(user, "MANAGE_REFERRALS", req);
  const body = await parseBody(req, patchSchema);

  const referral = await prisma.facilityReferral.findUnique({
    where: { id },
    select: { status: true, facilityId: true, fromDoctor: { select: { userId: true } } },
  });
  if (!referral) throw notFound("Referral not found");
  assertSameFacility(referral.facilityId, access.facility.id, "Referral");

  const allowed: Record<string, string[]> = {
    PENDING: ["ACCEPTED", "DECLINED"],
    ACCEPTED: ["FULFILLED"],
  };
  if (!allowed[referral.status]?.includes(body.status)) throw conflict("That referral has already been handled");

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.facilityReferral.updateMany({
      where: { id, status: referral.status },
      data: { status: body.status, handledAt: new Date() },
    });
    if (result.count !== 1) throw conflict("That referral has already been handled");
    await tx.facilityReferralEvent.create({
      data: { referralId: id, status: body.status, actorId: user.id, note: null },
    });
    return tx.facilityReferral.findUniqueOrThrow({
      where: { id },
      select: { id: true, status: true, handledAt: true },
    });
  });
  await queueNotification(referral.fromDoctor.userId, { kind: "DOCTOR_REFERRAL_UPDATED", referralId: id });

  await writeAudit({
    userId: user.id, actorRole: user.role, action: `FACILITY_REFERRAL_${body.status}`,
    resourceType: "FacilityReferral", resourceId: id,
    details: {}, facilityId: access.facility.id, req,
  });

  return NextResponse.json({ referral: updated });
});
