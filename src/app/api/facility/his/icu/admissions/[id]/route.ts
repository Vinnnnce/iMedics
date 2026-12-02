import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";
import { canMoveIcuAdmission, ICU_END_STATES, type IcuAdmissionStatus } from "@/lib/icu/rules";

const schema = z.object({
  status: z.enum(["ACTIVE", "STEP_DOWN_PLANNED", "DISCHARGED", "TRANSFERRED", "DECEASED"]).optional(), disposition: z.string().trim().min(3).max(300).optional(),
  /** Move the patient to another ICU unit (e.g. central ICU → Cardiac ICU). */
  unitId: z.string().uuid().optional(), attendingId: z.string().uuid().nullish(),
  carePlan: z.string().trim().max(5000).nullish(), problemList: z.array(z.object({ problem: z.string().trim().max(200), status: z.string().trim().max(30).optional() })).max(50).optional(),
});

export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireIcuClinical(user, req);
  const id = parseId((await params).id);
  const row = await prisma.icuAdmission.findFirst({
    where: { id, facilityId: access.facility.id },
    include: { unit: true, careTeam: { where: { endsAt: null }, include: { staff: { select: { id: true, fullName: true, facilityRole: true } } } }, alerts: { orderBy: { createdAt: "desc" }, take: 50 }, admission: { select: { patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true, dateOfBirth: true, gender: true } } } } },
  });
  if (!row) throw notFound("ICU admission not found");
  return NextResponse.json({ icuAdmission: row });
});

export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const row = await prisma.icuAdmission.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!row) throw notFound("ICU admission not found");
  if ((ICU_END_STATES as readonly string[]).includes(row.status)) throw conflict("This ICU admission has ended");
  if (body.status && body.status !== row.status) {
    if (!canMoveIcuAdmission(row.status as IcuAdmissionStatus, body.status)) throw conflict(`Cannot move from ${row.status.toLowerCase()} to ${body.status.toLowerCase()}`);
    if ((ICU_END_STATES as readonly string[]).includes(body.status) && !body.disposition) throw badRequest("A disposition is required to end an ICU admission");
  }
  if (body.unitId && body.unitId !== row.unitId) {
    const target = await prisma.icuUnit.findFirst({ where: { id: body.unitId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true } });
    if (!target) throw notFound("Target ICU unit not found or closed");
  }
  if (body.attendingId && !await prisma.facilityStaff.findFirst({ where: { id: body.attendingId, facilityId: access.facility.id, status: "ACTIVE", facilityRole: { in: ["DOCTOR", "SURGEON", "DEPARTMENT_HEAD"] } }, select: { id: true } })) throw conflict("The attending must be an active physician of this hospital");
  const ending = body.status && (ICU_END_STATES as readonly string[]).includes(body.status);
  await prisma.$transaction(async (tx) => {
    await tx.icuAdmission.update({ where: { id }, data: { ...(body.status ? { status: body.status } : {}), ...(body.unitId ? { unitId: body.unitId } : {}), ...(body.attendingId !== undefined ? { attendingId: body.attendingId } : {}), ...(body.carePlan !== undefined ? { carePlan: body.carePlan } : {}), ...(body.problemList ? { problemList: body.problemList as never } : {}), ...(body.disposition ? { disposition: body.disposition } : {}), ...(ending ? { endedAt: new Date() } : {}) } });
    if (body.unitId && body.unitId !== row.unitId) await tx.icuObservation.create({ data: { facilityId: access.facility.id, icuAdmissionId: id, kind: "NOTE", recordedById: user.id, values: { event: "UNIT_TRANSFER", from: row.unitId, to: body.unitId }, note: body.disposition ?? "Transferred between ICU units" } });
    if (ending) {
      await tx.icuCareTeamMember.updateMany({ where: { icuAdmissionId: id, endsAt: null }, data: { endsAt: new Date() } });
      await tx.icuAlert.updateMany({ where: { icuAdmissionId: id, status: { in: ["OPEN", "ACKNOWLEDGED", "SNOOZED", "ESCALATED"] } }, data: { status: "RESOLVED", resolution: "ICU admission ended" } });
    }
  });
  await auditHis(access, "ICU_ADMISSION_UPDATED", "IcuAdmission", id, req, { details: { from: row.status, to: body.status ?? null, unitChanged: Boolean(body.unitId && body.unitId !== row.unitId) } });
  return NextResponse.json({ ok: true });
});
