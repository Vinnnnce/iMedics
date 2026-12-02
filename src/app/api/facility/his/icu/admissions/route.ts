import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { conflict, notFound } from "@/lib/errors";
import { Prisma } from "@prisma/client";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { requireIcuClinical } from "@/lib/icu/access";

const schema = z.object({
  admissionId: z.string().uuid(), unitId: z.string().uuid(), attendingId: z.string().uuid().nullish(), bedId: z.string().uuid().nullish(),
  assessment: z.record(z.string(), z.unknown()).default({}), problemList: z.array(z.object({ problem: z.string().trim().max(200), status: z.string().trim().max(30).optional() })).max(50).default([]),
  carePlan: z.string().trim().max(5000).nullish(),
});

// GET /api/facility/his/icu/admissions?unitId=&status= — ICU patients (a central ICU query includes its sub-ICUs).
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireIcuClinical(user, req);
  const q = new URL(req.url).searchParams;
  const unitId = q.get("unitId");
  let unitIds: string[] | undefined;
  if (unitId) {
    const kids = await prisma.icuUnit.findMany({ where: { facilityId: access.facility.id, OR: [{ id: unitId }, { parentId: unitId }] }, select: { id: true } });
    unitIds = kids.map((k) => k.id);
  }
  const admissions = await prisma.icuAdmission.findMany({
    where: { facilityId: access.facility.id, status: q.get("status") ?? { in: ["ACTIVE", "STEP_DOWN_PLANNED"] }, ...(unitIds ? { unitId: { in: unitIds } } : {}) },
    orderBy: { admittedAt: "asc" }, take: 200,
    include: { unit: { select: { id: true, name: true } }, admission: { select: { id: true, patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true, dateOfBirth: true } } } }, alerts: { where: { status: { in: ["OPEN", "ESCALATED"] } }, select: { id: true, severity: true, title: true, status: true } } },
  });
  return NextResponse.json({ admissions });
});

// POST — admit a hospital inpatient to an ICU unit.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_ENCOUNTERS", req, ["HOSPITAL"]);
  const body = await parseBody(req, schema);
  const [hospitalAdmission, unit] = await Promise.all([
    prisma.admission.findFirst({ where: { id: body.admissionId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true, currentBedId: true } }),
    prisma.icuUnit.findFirst({ where: { id: body.unitId, facilityId: access.facility.id }, select: { id: true, status: true } }),
  ]);
  if (!hospitalAdmission) throw notFound("Active hospital admission not found");
  if (!unit) throw notFound("ICU unit not found");
  if (unit.status !== "ACTIVE") throw conflict("This ICU unit is closed");
  if (body.attendingId && !await prisma.facilityStaff.findFirst({ where: { id: body.attendingId, facilityId: access.facility.id, status: "ACTIVE", facilityRole: { in: ["DOCTOR", "SURGEON", "DEPARTMENT_HEAD"] } }, select: { id: true } })) throw conflict("The attending must be an active physician of this hospital");
  if (body.bedId) {
    const bed = await prisma.bed.findFirst({ where: { id: body.bedId, facilityId: access.facility.id }, select: { currentAdmissionId: true, ward: { select: { icuUnitId: true } } } });
    if (!bed) throw notFound("Bed not found");
    if (bed.ward.icuUnitId !== body.unitId) throw conflict("That bed is not in a ward linked to this ICU unit");
    if (bed.currentAdmissionId !== body.admissionId) throw conflict("Place the patient in that bed first (bed board), then admit to the ICU");
  }
  try {
    const row = await prisma.icuAdmission.create({ data: { facilityId: access.facility.id, unitId: body.unitId, admissionId: body.admissionId, bedId: body.bedId ?? hospitalAdmission.currentBedId, attendingId: body.attendingId ?? null, assessment: body.assessment as never, problemList: body.problemList as never, carePlan: body.carePlan ?? null, admittedById: user.id } });
    await auditHis(access, "ICU_ADMITTED", "IcuAdmission", row.id, req, { details: { unitId: body.unitId } });
    return NextResponse.json({ icuAdmission: row }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("This patient already has an active ICU admission");
    throw e;
  }
});
