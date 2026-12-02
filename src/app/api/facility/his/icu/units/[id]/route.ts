import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";

const schema = z.object({
  name: z.string().trim().min(2).max(120).optional(), specialty: z.string().trim().max(40).nullish(), location: z.string().trim().max(160).nullish(), capacity: z.number().int().min(0).max(500).nullish(),
  leadStaffId: z.string().uuid().nullish(), status: z.enum(["ACTIVE", "CLOSED"]).optional(), policies: z.record(z.string(), z.unknown()).optional(),
  escalationContacts: z.array(z.object({ name: z.string().trim().max(120), role: z.string().trim().max(60), phone: z.string().trim().max(40).optional() })).max(20).optional(),
  /** Link wards to this unit so their beds count as ICU beds. */
  linkWardIds: z.array(z.string().uuid()).max(50).optional(),
});

export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const unit = await prisma.icuUnit.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!unit) throw notFound("ICU unit not found");
  if (body.status === "CLOSED") {
    const active = await prisma.icuAdmission.count({ where: { unitId: id, status: { in: ["ACTIVE", "STEP_DOWN_PLANNED"] } } });
    if (active > 0) throw conflict("Transfer or discharge the ICU patients before closing this unit");
    if (await prisma.icuUnit.count({ where: { parentId: id, status: "ACTIVE" } })) throw conflict("Close its sub-ICUs first");
  }
  if (body.leadStaffId && !await prisma.facilityStaff.findFirst({ where: { id: body.leadStaffId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true } })) throw notFound("Lead staff member not found in this facility");
  const { linkWardIds, policies, escalationContacts, ...rest } = body;
  await prisma.$transaction(async (tx) => {
    if (linkWardIds) {
      const wards = await tx.ward.findMany({ where: { id: { in: linkWardIds }, facilityId: access.facility.id }, select: { id: true } });
      if (wards.length !== new Set(linkWardIds).size) throw notFound("One or more wards were not found");
      await tx.ward.updateMany({ where: { icuUnitId: id, facilityId: access.facility.id }, data: { icuUnitId: null } });
      await tx.ward.updateMany({ where: { id: { in: linkWardIds }, facilityId: access.facility.id }, data: { icuUnitId: id } });
    }
    await tx.icuUnit.update({ where: { id }, data: { ...rest, ...(policies ? { policies: policies as never } : {}), ...(escalationContacts ? { escalationContacts: escalationContacts as never } : {}) } });
  });
  await auditHis(access, "ICU_UNIT_UPDATED", "IcuUnit", id, req, { details: { fields: Object.keys(body) } });
  return NextResponse.json({ ok: true });
});
