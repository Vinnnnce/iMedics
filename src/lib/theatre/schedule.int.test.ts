import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";

/**
 * The theatre schedule as the ward actually sees it: real rows in a real
 * PostgreSQL database, read through the same query the theatre page and the
 * operations API run, joined to the patient, admission, theatre, department and
 * team. Also proves the conflict engine reads live bookings rather than a
 * client-side list.
 *
 * Skipped unless HIS_TEST_DATABASE_URL points at a migrated, disposable database.
 */
const url = process.env.HIS_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const enabled = Boolean(url);

describe.skipIf(!enabled)("operating theatre schedule", () => {
  let prisma: PrismaClient;
  let facilityId: string;
  let theatreId: string;
  let operationId: string;
  let patientId: string;
  const start = new Date(Date.now() + 3_600_000);
  const end = new Date(start.getTime() + 90 * 60_000);
  const operationNumber = `QA-OP-${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    prisma = (await import("@/lib/prisma")).prisma as PrismaClient;
    const { seed } = await import("../test-support/seed");

    const facility = await seed(prisma, "LabStaffProfile", {}, { kind: "HOSPITAL", organizationName: `QA Theatre Hospital ${randomUUID().slice(0, 6)}` });
    facilityId = facility.id;
    const department = await seed(prisma, "FacilityDepartment", { anchors: { LabStaffProfile: facilityId } });
    const theatre = await seed(prisma, "OperationTheatre", { anchors: { LabStaffProfile: facilityId } }, {
      facilityId, name: `Theatre ${randomUUID().slice(0, 6)}`, departmentId: department.id, equipment: ["LAPAROSCOPE"],
    });
    theatreId = theatre.id;
    const patient = await seed(prisma, "Patient");
    patientId = patient.id;
    const admission = await seed(prisma, "Admission", { anchors: { LabStaffProfile: facilityId, Patient: patientId } });
    const staff = await seed(prisma, "FacilityStaff", { anchors: { LabStaffProfile: facilityId, User: undefined as unknown as string } });
    const operation = await seed(prisma, "Operation", { anchors: { LabStaffProfile: facilityId, Patient: patientId } }, {
      facilityId, patientId, theatreId, departmentId: department.id, admissionId: admission.id,
      operationNumber, name: "Laparoscopic cholecystectomy", status: "CONFIRMED", urgency: "ELECTIVE",
      scheduledDate: start, scheduledStart: start, expectedEnd: end, expectedMinutes: 90,
      consentStatus: "SIGNED", preopAssessmentStatus: "CLEARED", bloodGroup: "O", bloodGroupSource: "Verified crossmatch 2026-12-01",
    });
    operationId = operation.id;
    await seed(prisma, "OperationTeamMember", { anchors: { Operation: operationId, FacilityStaff: staff.id } }, {
      operationId, staffId: staff.id, role: "LEAD_SURGEON", confirmed: true,
    });
  }, 120_000);

  afterAll(async () => { await prisma?.$disconnect(); });

  it("lists the booked operation with its patient, theatre, department and team", async () => {
    const rows = await prisma.operation.findMany({
      where: { facilityId, scheduledStart: { gte: new Date(start.getTime() - 3_600_000), lt: new Date(start.getTime() + 86_400_000) } },
      orderBy: [{ scheduledStart: "asc" }],
      include: {
        patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, bloodGroup: true } },
        theatre: { select: { name: true } },
        department: { select: { name: true } },
        team: { include: { staff: { select: { fullName: true, facilityRole: true } } } },
      },
    });
    const row = rows.find((r) => r.id === operationId);
    expect(row).toBeDefined();
    expect(row!.operationNumber).toBe(operationNumber);
    expect(row!.patient.id).toBe(patientId);
    expect(row!.theatre?.name).toMatch(/^Theatre /);
    expect(row!.department?.name).toBeTruthy();
    expect(row!.team).toHaveLength(1);
    expect(row!.team[0].staff.fullName).toBeTruthy();
    expect(row!.bloodGroupSource).toContain("Verified crossmatch");
  });

  it("counts the operation against its theatre's active load", async () => {
    const theatres = await prisma.operationTheatre.findMany({
      where: { facilityId, active: true },
      include: { _count: { select: { operations: { where: { status: { in: ["SCHEDULED", "CONFIRMED", "PATIENT_PREP", "IN_THEATRE", "IN_PROGRESS", "POSTOP_RECOVERY"] } } } } } },
    });
    const theatre = theatres.find((t) => t.id === theatreId)!;
    expect(theatre._count.operations).toBe(1);
  });

  it("detects a room conflict against the live booking", async () => {
    const { detectConflicts, loadOverlapCandidates } = await import("./scheduling");
    const candidates = await loadOverlapCandidates(facilityId, start, end);
    expect(candidates.map((c) => c.id)).toContain(operationId);
    const conflicts = detectConflicts({
      theatreId, start: new Date(start.getTime() + 15 * 60_000), end: new Date(end.getTime() + 15 * 60_000),
      staffIds: [], candidates, excludeOperationId: undefined,
    });
    expect(conflicts.map((c) => c.type)).toContain("ROOM");
    const ignored = detectConflicts({
      theatreId, start: new Date(start.getTime() + 15 * 60_000), end: new Date(end.getTime() + 15 * 60_000),
      staffIds: [], candidates, excludeOperationId: operationId,
    });
    expect(ignored.map((c) => c.type)).not.toContain("ROOM");
  });
});
