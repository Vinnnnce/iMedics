import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { assertDepartmentInScope } from "@/lib/organization/department-scope";

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().trim().max(40).optional(),
  departmentId: z.string().uuid().nullish(),
  genderPolicy: z.enum(["MALE", "FEMALE", "MIXED", "PEDIATRIC", "ISOLATION"]).nullish(),
  notes: z.string().trim().max(500).optional(),
  wardType: z.string().trim().max(40).nullish(),
  specialty: z.string().trim().max(60).nullish(),
  location: z.string().trim().max(160).nullish(),
  isolationCapable: z.boolean().optional(),
  capacity: z.number().int().min(0).max(1000).nullish(),
  minAge: z.number().int().min(0).max(120).nullish(),
  maxAge: z.number().int().min(0).max(130).nullish(),
  responsibleStaffId: z.string().uuid().nullish(),
}).refine((v) => v.minAge == null || v.maxAge == null || v.minAge <= v.maxAge, { message: "minAge cannot exceed maxAge" });

const GENDER_POLICY_LABEL: Record<string, string> = {
  MALE: "Male only", FEMALE: "Female only", MIXED: "Mixed", PEDIATRIC: "Pediatric", ISOLATION: "Isolation",
};

// GET /api/facility/his/wards — wards with live bed occupancy.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const departmentIds = access.departmentIds ?? null;
  const wards = await prisma.ward.findMany({
    where: {
      facilityId: access.facility.id,
      ...(departmentIds !== null ? { departmentId: { in: departmentIds } } : {}),
    },
    orderBy: { name: "asc" },
    include: {
      beds: { select: { id: true, status: true, label: true } },
    },
  });
  const result = wards.map((w) => {
    const beds = w.beds;
    return {
      id: w.id,
      name: w.name,
      code: w.code,
      departmentId: w.departmentId,
      genderPolicy: w.genderPolicy,
      genderPolicyLabel: w.genderPolicy ? GENDER_POLICY_LABEL[w.genderPolicy] ?? w.genderPolicy : null,
      notes: w.notes,
      wardType: w.wardType, specialty: w.specialty, location: w.location, isolationCapable: w.isolationCapable,
      capacity: w.capacity, status: w.status, minAge: w.minAge, maxAge: w.maxAge, icuUnitId: w.icuUnitId,
      totalBeds: beds.length,
      available: beds.filter((b) => b.status === "AVAILABLE").length,
      occupied: beds.filter((b) => b.status === "OCCUPIED").length,
      reserved: beds.filter((b) => b.status === "RESERVED").length,
      cleaning: beds.filter((b) => b.status === "CLEANING").length,
      maintenance: beds.filter((b) => b.status === "MAINTENANCE").length,
      isolation: beds.filter((b) => b.status === "ISOLATION").length,
    };
  });
  return NextResponse.json({ wards: result });
});

// POST /api/facility/his/wards — create a ward.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const body = await parseBody(req, createSchema);
  assertDepartmentInScope(access.departmentIds ?? null, body.departmentId);

  if (body.responsibleStaffId) {
    const lead = await prisma.facilityStaff.findFirst({ where: { id: body.responsibleStaffId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true } });
    if (!lead) throw notFound("Responsible staff member not found in this facility");
  }
  if (body.departmentId) {
    const dept = await prisma.facilityDepartment.findFirst({
      where: { id: body.departmentId, facilityId: access.facility.id },
      select: { id: true },
    });
    if (!dept) throw notFound("Department not found");
  }

  const ward = await prisma.ward.create({
    data: {
      facilityId: access.facility.id,
      name: body.name,
      code: body.code ?? null,
      departmentId: body.departmentId ?? null,
      genderPolicy: body.genderPolicy ?? null,
      notes: body.notes ?? null,
      wardType: body.wardType ?? null, specialty: body.specialty ?? null, location: body.location ?? null,
      isolationCapable: body.isolationCapable ?? false, capacity: body.capacity ?? null,
      minAge: body.minAge ?? null, maxAge: body.maxAge ?? null, responsibleStaffId: body.responsibleStaffId ?? null,
    },
    select: { id: true, name: true },
  });
  await auditHis(access, "WARD_CREATED", "Ward", ward.id, req, { details: { name: ward.name } });
  return NextResponse.json({ ward }, { status: 201 });
});
