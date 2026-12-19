import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { assertDepartmentInScope } from "@/lib/organization/department-scope";

const upsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(40).optional(),
  departmentId: z.string().uuid().nullish(),
  location: z.string().trim().max(160).optional(),
  status: z.enum(["AVAILABLE", "IN_USE", "CLEANING", "MAINTENANCE", "RESERVED"]).default("AVAILABLE"),
  equipment: z.array(z.string().trim().max(80)).max(40).default([]),
  notes: z.string().trim().max(2000).optional(),
  active: z.boolean().default(true),
});

// GET /api/facility/theatres — theatres and today's load.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const theatres = await prisma.operationTheatre.findMany({
    where: {
      facilityId: access.facility.id,
      ...(access.departmentIds !== null ? { departmentId: { in: access.departmentIds } } : {}),
    },
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: {
      _count: { select: { operations: { where: {
        status: { in: ["SCHEDULED", "CONFIRMED", "PATIENT_PREP", "IN_THEATRE", "IN_PROGRESS"] },
        ...(access.departmentIds !== null ? { departmentId: { in: access.departmentIds } } : {}),
      } } } },
    },
  });
  return NextResponse.json({ theatres });
});

// POST /api/facility/theatres — create or update a theatre.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const data = await parseBody(req, upsertSchema);
  const facilityId = access.facility.id;
  assertDepartmentInScope(access.departmentIds, data.departmentId);

  if (data.departmentId) {
    const dept = await prisma.facilityDepartment.findFirst({ where: { id: data.departmentId, facilityId, active: true, archivedAt: null }, select: { id: true } });
    if (!dept) throw badRequest("That department is not part of your facility");
  }
  if (data.id && access.departmentIds !== null) {
    const existing = await prisma.operationTheatre.findFirst({
      where: { id: data.id, facilityId, departmentId: { in: access.departmentIds } },
      select: { id: true },
    });
    if (!existing) throw notFound("Theatre not found");
  }
  const duplicate = await prisma.operationTheatre.findFirst({
    where: { facilityId, name: data.name, ...(data.id ? { id: { not: data.id } } : {}) },
    select: { id: true },
  });
  if (duplicate) throw conflict("A theatre with that name already exists");

  const payload = {
    name: data.name, code: data.code ?? null, departmentId: data.departmentId ?? null,
    location: data.location ?? null, status: data.status, equipment: data.equipment,
    notes: data.notes ?? null, active: data.active,
  };
  const theatre = data.id
    ? await prisma.operationTheatre.update({ where: { id: data.id }, data: payload })
    : await prisma.operationTheatre.create({ data: { ...payload, facilityId } });

  await writeAudit({
    userId: user.id, actorRole: user.role, action: data.id ? "THEATRE_UPDATED" : "THEATRE_CREATED",
    resourceType: "OperationTheatre", resourceId: theatre.id, facilityId, details: { name: theatre.name, status: theatre.status }, req,
  });
  return NextResponse.json({ theatre }, { status: data.id ? 200 : 201 });
});
