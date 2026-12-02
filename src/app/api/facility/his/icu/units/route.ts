import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";

const schema = z.object({
  name: z.string().trim().min(2).max(120), code: z.string().trim().max(40).nullish(), specialty: z.string().trim().max(40).nullish(),
  parentId: z.string().uuid().nullish(), location: z.string().trim().max(160).nullish(), capacity: z.number().int().min(0).max(500).nullish(),
  leadStaffId: z.string().uuid().nullish(), policies: z.record(z.string(), z.unknown()).default({}),
  escalationContacts: z.array(z.object({ name: z.string().trim().max(120), role: z.string().trim().max(60), phone: z.string().trim().max(40).optional() })).max(20).default([]),
});

// GET /api/facility/his/icu/units — the central ICU and its sub-ICUs with live census.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireIcuClinical(user, req);
  const units = await prisma.icuUnit.findMany({
    where: { facilityId: access.facility.id }, orderBy: [{ parentId: "asc" }, { name: "asc" }],
    include: { _count: { select: { admissions: { where: { status: { in: ["ACTIVE", "STEP_DOWN_PLANNED"] } } } } }, wards: { select: { id: true, name: true } } },
  });
  return NextResponse.json({ units });
});

// POST — create the central ICU (no parent) or a sub-ICU. Sub-ICUs sit directly under a central ICU of the same hospital.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const body = await parseBody(req, schema);
  if (body.parentId) {
    const parent = await prisma.icuUnit.findFirst({ where: { id: body.parentId, facilityId: access.facility.id }, select: { id: true, parentId: true } });
    if (!parent) throw notFound("Parent ICU not found");
    if (parent.parentId) throw badRequest("Sub-ICUs sit directly under the central ICU; they cannot be nested further");
  }
  if (body.leadStaffId && !await prisma.facilityStaff.findFirst({ where: { id: body.leadStaffId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true } })) throw notFound("Lead staff member not found in this facility");
  try {
    const unit = await prisma.icuUnit.create({ data: { facilityId: access.facility.id, name: body.name, code: body.code ?? null, specialty: body.specialty ?? null, parentId: body.parentId ?? null, location: body.location ?? null, capacity: body.capacity ?? null, leadStaffId: body.leadStaffId ?? null, policies: body.policies as never, escalationContacts: body.escalationContacts as never } });
    await auditHis(access, "ICU_UNIT_CREATED", "IcuUnit", unit.id, req, { details: { name: body.name, sub: Boolean(body.parentId) } });
    return NextResponse.json({ unit }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("An ICU unit with this name already exists");
    throw e;
  }
});
