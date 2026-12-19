import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { badRequest, notFound } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { detectConflicts, loadOverlapCandidates, operationReference, safetyBlockers } from "@/lib/theatre/scheduling";
import { assertDepartmentInScope } from "@/lib/organization/department-scope";
import { assertActiveConsent } from "@/lib/patient-consent";

const TEAM_ROLES = [
  "LEAD_SURGEON", "ASSISTANT_SURGEON", "ANAESTHESIOLOGIST", "ANAESTHESIA_ASSISTANT",
  "SCRUB_NURSE", "CIRCULATING_NURSE", "OTHER",
] as const;

const listSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  status: z.string().max(40).optional(),
  theatreId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  surgeonStaffId: z.string().uuid().optional(),
  urgency: z.enum(["ELECTIVE", "EMERGENCY"]).optional(),
  patientId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

const teamSchema = z.object({
  staffId: z.string().uuid(),
  role: z.enum(TEAM_ROLES),
});

const createSchema = z.object({
  patientId: z.string().uuid(),
  admissionId: z.string().uuid().nullish(),
  theatreId: z.string().uuid().nullish(),
  departmentId: z.string().uuid().nullish(),
  subdepartmentId: z.string().uuid().nullish(),
  name: z.string().trim().min(2).max(200),
  category: z.string().trim().max(80).optional(),
  classification: z.string().trim().max(40).optional(),
  urgency: z.enum(["ELECTIVE", "EMERGENCY"]).default("ELECTIVE"),
  diagnosis: z.string().trim().max(2000).optional(),
  secondaryDiagnosis: z.string().trim().max(2000).optional(),
  plannedProcedure: z.string().trim().max(4000).optional(),
  anaesthesiaType: z.string().trim().max(80).optional(),
  specialRequirements: z.string().trim().max(4000).optional(),
  equipment: z.array(z.string().trim().max(80)).max(40).default([]),
  scheduledStart: z.coerce.date(),
  expectedMinutes: z.number().int().min(5).max(1440).default(60),
  preopAssessmentStatus: z.enum(["PENDING", "CLEARED", "COMPLETED", "FIT", "NOT_REQUIRED"]).default("PENDING"),
  consentStatus: z.enum(["PENDING", "OBTAINED", "EMERGENCY_EXCEPTION", "REFUSED"]).default("PENDING"),
  bloodGroup: z.string().trim().max(8).optional(),
  rhesusFactor: z.string().trim().max(8).optional(),
  bloodGroupSource: z.string().trim().max(120).optional(),
  estimatedBloodLossMl: z.number().int().min(0).max(20000).nullish(),
  transfusionRequired: z.boolean().default(false),
  bloodUnitsRequested: z.number().int().min(0).max(50).default(0),
  bloodUnitsCrossmatched: z.number().int().min(0).max(50).default(0),
  bloodBankConfirmed: z.boolean().default(false),
  postopDestination: z.string().trim().max(120).optional(),
  theatreNotes: z.string().trim().max(8000).optional(),
  team: z.array(teamSchema).max(20),
  overrideReason: z.string().trim().min(5).max(500).optional(),
});

const operationSelect = {
  id: true, operationNumber: true, name: true, category: true, classification: true, urgency: true,
  status: true, diagnosis: true, secondaryDiagnosis: true, plannedProcedure: true, anaesthesiaType: true,
  specialRequirements: true, equipment: true, scheduledDate: true, scheduledStart: true, expectedMinutes: true,
  expectedEnd: true, actualStart: true, actualEnd: true, preopAssessmentStatus: true, consentStatus: true,
  bloodGroup: true, rhesusFactor: true, bloodGroupSource: true, estimatedBloodLossMl: true, actualBloodLossMl: true,
  transfusionRequired: true, bloodUnitsRequested: true, bloodUnitsCrossmatched: true, bloodBankConfirmed: true,
  postopDestination: true, postopDiagnosis: true, postopNotes: true, complications: true, theatreNotes: true,
  cancellationReason: true, postponedReason: true, overrideReason: true, departmentId: true, subdepartmentId: true,
  theatreId: true, admissionId: true, patientId: true,
  createdAt: true, updatedAt: true,
  theatre: { select: { id: true, name: true } },
  patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, bloodGroup: true } },
  admission: { select: { id: true, ward: true, bed: true, status: true, currentWard: { select: { name: true } }, currentBed: { select: { label: true } } } },
  team: { select: { id: true, staffId: true, role: true, staff: { select: { id: true, fullName: true, professionalTitle: true, specialty: true, facilityRole: true } } } },
} as const;

// GET /api/facility/operations — searchable operation schedule.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const q = parseQuery(req, listSchema);

  const where: Record<string, unknown> = { facilityId: access.facility.id };
  if (q.status) where.status = q.status;
  if (q.theatreId) where.theatreId = q.theatreId;
  if (q.departmentId) {
    assertDepartmentInScope(access.departmentIds, q.departmentId);
    where.departmentId = q.departmentId;
  } else if (access.departmentIds !== null) {
    where.departmentId = { in: access.departmentIds };
  }
  if (q.urgency) where.urgency = q.urgency;
  if (q.patientId) where.patientId = q.patientId;
  if (q.surgeonStaffId) where.team = { some: { staffId: q.surgeonStaffId, role: "LEAD_SURGEON" } };
  if (q.from || q.to) {
    where.scheduledStart = {
      ...(q.from ? { gte: q.from } : {}),
      ...(q.to ? { lte: q.to } : {}),
    };
  }

  const operations = await prisma.operation.findMany({
    where,
    orderBy: [{ scheduledStart: "asc" }],
    take: q.limit,
    select: operationSelect,
  });
  return NextResponse.json({ operations });
});

// POST /api/facility/operations — schedule an operation after room, staff and
// equipment conflict checks. Safety blockers can never be overridden.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "MANAGE_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const data = await parseBody(req, createSchema);
  const facilityId = access.facility.id;
  assertDepartmentInScope(access.departmentIds, data.departmentId);

  const patient = await prisma.patient.findFirst({
    where: { id: data.patientId, deletedAt: null },
    select: { id: true, bloodGroup: true },
  });
  if (!patient) throw notFound("Patient not found");
  if (data.consentStatus === "OBTAINED") {
    await assertActiveConsent({
      patientId: data.patientId,
      facilityId,
      action: "SURGICAL_PROCEDURE",
      resourceType: "Operation",
    });
  }

  if (data.admissionId) {
    const admission = await prisma.admission.findFirst({
      where: { id: data.admissionId, patientId: data.patientId, facilityId },
      select: { id: true },
    });
    if (!admission) throw badRequest("The selected admission does not belong to this patient at your facility");
  }

  if (data.theatreId) {
    const theatre = await prisma.operationTheatre.findFirst({ where: { id: data.theatreId, facilityId, active: true }, select: { id: true, departmentId: true } });
    if (!theatre) throw badRequest("That theatre is not available at your facility");
    assertDepartmentInScope(access.departmentIds, theatre.departmentId);
  }
  for (const deptId of [data.departmentId, data.subdepartmentId]) {
    if (!deptId) continue;
    const dept = await prisma.facilityDepartment.findFirst({ where: { id: deptId, facilityId, active: true }, select: { id: true, parentId: true } });
    if (!dept) throw badRequest("That department is not available at your facility");
    if (deptId === data.subdepartmentId && dept.parentId !== data.departmentId) {
      throw badRequest("The selected subdepartment does not belong to the selected department");
    }
  }

  const staffIds = [...new Set(data.team.map((t) => t.staffId))];
  if (staffIds.length) {
    const staff = await prisma.facilityStaff.findMany({
      where: {
        id: { in: staffIds },
        facilityId,
        status: { in: ["ACTIVE", "INVITED"] },
        ...(access.departmentIds !== null ? { departmentId: { in: access.departmentIds } } : {}),
      },
      select: { id: true },
    });
    if (staff.length !== staffIds.length) throw badRequest("Every theatre team member must be an active staff member of your facility");
  }
  const leads = data.team.filter((t) => t.role === "LEAD_SURGEON");
  if (leads.length !== 1) throw badRequest("Select exactly one lead surgeon");

  const start = data.scheduledStart;
  const end = new Date(start.getTime() + data.expectedMinutes * 60_000);
  const candidates = await loadOverlapCandidates(facilityId, start, end);
  const conflicts = detectConflicts({
    theatreId: data.theatreId ?? null,
    start, end, staffIds, equipment: data.equipment, candidates,
  });
  const blockers = safetyBlockers({
    consentStatus: data.consentStatus,
    preopAssessmentStatus: data.preopAssessmentStatus,
    transfusionRequired: data.transfusionRequired,
    bloodBankConfirmed: data.bloodBankConfirmed,
    bloodUnitsRequested: data.bloodUnitsRequested,
    bloodUnitsCrossmatched: data.bloodUnitsCrossmatched,
    bloodGroup: data.bloodGroup ?? patient.bloodGroup,
    urgency: data.urgency,
  });

  if (blockers.length) {
    return NextResponse.json({ error: "Patient safety checks failed", blockers, conflicts }, { status: 409 });
  }
  if (conflicts.length && !data.overrideReason) {
    return NextResponse.json(
      { error: "Scheduling conflicts detected", conflicts, requiresOverride: true },
      { status: 409 },
    );
  }

  const operation = await prisma.$transaction(async (tx) => {
    const created = await tx.operation.create({
      data: {
        facilityId,
        patientId: data.patientId,
        admissionId: data.admissionId ?? null,
        theatreId: data.theatreId ?? null,
        departmentId: data.departmentId ?? null,
        subdepartmentId: data.subdepartmentId ?? null,
        operationNumber: operationReference(start),
        name: data.name,
        category: data.category ?? null,
        classification: data.classification ?? null,
        urgency: data.urgency,
        diagnosis: data.diagnosis ?? null,
        secondaryDiagnosis: data.secondaryDiagnosis ?? null,
        plannedProcedure: data.plannedProcedure ?? null,
        anaesthesiaType: data.anaesthesiaType ?? null,
        specialRequirements: data.specialRequirements ?? null,
        equipment: data.equipment,
        scheduledDate: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())),
        scheduledStart: start,
        expectedMinutes: data.expectedMinutes,
        expectedEnd: end,
        preopAssessmentStatus: data.preopAssessmentStatus,
        consentStatus: data.consentStatus,
        bloodGroup: data.bloodGroup ?? patient.bloodGroup ?? null,
        rhesusFactor: data.rhesusFactor ?? null,
        bloodGroupSource: data.bloodGroupSource ?? (data.bloodGroup ? "Entered on operation record" : null),
        estimatedBloodLossMl: data.estimatedBloodLossMl ?? null,
        transfusionRequired: data.transfusionRequired,
        bloodUnitsRequested: data.bloodUnitsRequested,
        bloodUnitsCrossmatched: data.bloodUnitsCrossmatched,
        bloodBankConfirmed: data.bloodBankConfirmed,
        postopDestination: data.postopDestination ?? null,
        theatreNotes: data.theatreNotes ?? null,
        overrideReason: data.overrideReason ?? null,
        createdById: user.id,
        team: { create: data.team.map((t) => ({ staffId: t.staffId, role: t.role })) },
        events: { create: { status: "SCHEDULED", actorId: user.id, note: data.overrideReason ? `Scheduled with override: ${data.overrideReason}` : "Operation scheduled" } },
      },
      select: operationSelect,
    });
    if (data.theatreId) {
      await tx.operationTheatre.update({ where: { id: data.theatreId }, data: { status: "RESERVED" } });
    }
    return created;
  });

  await writeAudit({
    userId: user.id, actorRole: user.role, action: "OPERATION_SCHEDULED", resourceType: "Operation",
    resourceId: operation.id, facilityId, patientId: data.patientId,
    details: { patientId: data.patientId, theatreId: data.theatreId ?? null, conflictsOverridden: conflicts.length, overrideReason: data.overrideReason ?? null },
    req,
  });

  return NextResponse.json({ operation, conflicts }, { status: 201 });
});
