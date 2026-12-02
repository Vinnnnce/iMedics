import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";

const schema = z.object({ status: z.enum(["AVAILABLE", "IN_USE", "MAINTENANCE", "OUT_OF_SERVICE"]).optional(), assignedAdmissionId: z.string().uuid().nullish(), nextMaintenanceAt: z.coerce.date().nullish(), maintained: z.boolean().optional() });

export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireIcuClinical(user, req);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const item = await prisma.icuEquipment.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!item) throw notFound("Equipment not found");
  if (body.assignedAdmissionId && !await prisma.icuAdmission.findFirst({ where: { id: body.assignedAdmissionId, facilityId: access.facility.id, status: { in: ["ACTIVE", "STEP_DOWN_PLANNED"] } }, select: { id: true } })) throw notFound("Active ICU admission not found");
  if (body.assignedAdmissionId && ["MAINTENANCE", "OUT_OF_SERVICE"].includes(body.status ?? item.status)) throw conflict("Equipment that is out of service cannot be assigned to a patient");
  if (body.assignedAdmissionId && item.status !== "AVAILABLE" && item.assignedAdmissionId !== body.assignedAdmissionId) throw conflict("This equipment is not available");
  await prisma.icuEquipment.update({ where: { id }, data: { ...(body.status ? { status: body.status } : {}), ...(body.assignedAdmissionId !== undefined ? { assignedAdmissionId: body.assignedAdmissionId, ...(body.assignedAdmissionId ? { status: "IN_USE" } : {}) } : {}), ...(body.nextMaintenanceAt !== undefined ? { nextMaintenanceAt: body.nextMaintenanceAt } : {}), ...(body.maintained ? { lastMaintenanceAt: new Date() } : {}) } });
  await auditHis(access, "ICU_EQUIPMENT_UPDATED", "IcuEquipment", id, req, { details: { status: body.status ?? null } });
  return NextResponse.json({ ok: true });
});
