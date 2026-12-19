import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { assertDepartmentInScope } from "@/lib/organization/department-scope";

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  code: z.string().trim().max(40).nullish(),
  departmentId: z.string().uuid().nullish(),
  genderPolicy: z.enum(["MALE", "FEMALE", "MIXED", "PEDIATRIC", "ISOLATION"]).nullish(),
  notes: z.string().trim().max(500).nullish(),
  wardType: z.string().trim().max(40).nullish(),
  specialty: z.string().trim().max(60).nullish(),
  location: z.string().trim().max(160).nullish(),
  isolationCapable: z.boolean().optional(),
  capacity: z.number().int().min(0).max(1000).nullish(),
  minAge: z.number().int().min(0).max(120).nullish(),
  maxAge: z.number().int().min(0).max(130).nullish(),
  responsibleStaffId: z.string().uuid().nullish(),
  /** Temporary closure / maintenance. Closing is refused while beds are occupied unless they are being moved first. */
  status: z.enum(["ACTIVE", "CLOSED", "MAINTENANCE"]).optional(),
  statusReason: z.string().trim().min(3).max(300).optional(),
});

// PATCH /api/facility/his/wards/[id] — update ward details.
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const ward = await prisma.ward.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!ward) throw notFound("Ward not found");
  assertDepartmentInScope(access.departmentIds ?? null, ward.departmentId);
  const body = await parseBody(req, patchSchema);
  if (body.departmentId !== undefined) assertDepartmentInScope(access.departmentIds ?? null, body.departmentId);
  if (body.status && body.status !== "ACTIVE") {
    if (!body.statusReason) throw badRequest("A reason is required to close a ward or mark it for maintenance");
    const occupied = await prisma.bed.count({ where: { wardId: id, status: { in: ["OCCUPIED", "RESERVED"] } } });
    if (occupied > 0) throw conflict("Move or discharge patients (and cancel reservations) before closing this ward");
  }
  if (body.responsibleStaffId) {
    const lead = await prisma.facilityStaff.findFirst({ where: { id: body.responsibleStaffId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true } });
    if (!lead) throw notFound("Responsible staff member not found in this facility");
  }
  if (body.departmentId) {
    const dept = await prisma.facilityDepartment.findFirst({ where: { id: body.departmentId, facilityId: access.facility.id }, select: { id: true } });
    if (!dept) throw notFound("Department not found");
  }

  const updated = await prisma.ward.update({
    where: { id },
    data: {
      ...(body.name ? { name: body.name } : {}),
      ...(body.code !== undefined ? { code: body.code } : {}),
      ...(body.departmentId !== undefined ? { departmentId: body.departmentId } : {}),
      ...(body.genderPolicy !== undefined ? { genderPolicy: body.genderPolicy } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      ...(body.wardType !== undefined ? { wardType: body.wardType } : {}),
      ...(body.specialty !== undefined ? { specialty: body.specialty } : {}),
      ...(body.location !== undefined ? { location: body.location } : {}),
      ...(body.isolationCapable !== undefined ? { isolationCapable: body.isolationCapable } : {}),
      ...(body.capacity !== undefined ? { capacity: body.capacity } : {}),
      ...(body.minAge !== undefined ? { minAge: body.minAge } : {}),
      ...(body.maxAge !== undefined ? { maxAge: body.maxAge } : {}),
      ...(body.responsibleStaffId !== undefined ? { responsibleStaffId: body.responsibleStaffId } : {}),
      ...(body.status ? { status: body.status } : {}),
    },
    select: { id: true, name: true },
  });
  await auditHis(access, "WARD_UPDATED", "Ward", id, req, { details: { changes: body } });
  return NextResponse.json({ ward: updated });
});

// DELETE /api/facility/his/wards/[id] — delete an empty ward.
export const DELETE = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const ward = await prisma.ward.findFirst({
    where: { id, facilityId: access.facility.id },
    include: { beds: { where: { status: { in: ["OCCUPIED", "RESERVED"] } }, select: { id: true } } },
  });
  if (!ward) throw notFound("Ward not found");
  assertDepartmentInScope(access.departmentIds ?? null, ward.departmentId);
  if (ward.beds.length > 0) {
    throw conflict("Cannot delete a ward with occupied or reserved beds");
  }
  await prisma.ward.delete({ where: { id } });
  await auditHis(access, "WARD_DELETED", "Ward", id, req, { details: { name: ward.name } });
  return NextResponse.json({ ok: true });
});

const bedSchema = z.object({
  labels: z.array(z.string().trim().min(1).max(20)).min(1).max(200),
  bedClass: z.string().trim().max(30).optional(),
  room: z.string().trim().max(40).optional(),
  capabilities: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  accessible: z.boolean().optional(),
});

// POST /api/facility/his/wards/[id] — add beds to a ward (bulk by label).
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const ward = await prisma.ward.findFirst({ where: { id, facilityId: access.facility.id }, select: { id: true, name: true, departmentId: true } });
  if (!ward) throw notFound("Ward not found");
  assertDepartmentInScope(access.departmentIds ?? null, ward.departmentId);
  const body = await parseBody(req, bedSchema);
  if (new Set(body.labels).size !== body.labels.length) throw badRequest("Bed labels must be unique");

  const created = await prisma.$transaction(async (tx) => {
    const rows: { id: string; label: string }[] = [];
    for (const label of body.labels) {
      const bed = await tx.bed.create({
        data: {
          facilityId: access.facility.id, wardId: id, label, bedClass: body.bedClass ?? null, room: body.room ?? null,
          capabilities: body.capabilities ?? [], accessible: body.accessible ?? false,
        },
        select: { id: true, label: true },
      });
      rows.push(bed);
    }
    return rows;
  });
  await auditHis(access, "BEDS_ADDED", "Ward", id, req, { details: { count: created.length } });
  return NextResponse.json({ beds: created }, { status: 201 });
});
