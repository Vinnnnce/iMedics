import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";

// GET /api/facility/operations/options — everything the scheduling form needs:
// theatres, the department tree, active staff and currently admitted patients.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "VIEW_OPERATIONS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const facilityId = access.facility.id;
  const departmentFilter = access.departmentIds === null
    ? {}
    : { departmentId: { in: access.departmentIds } };

  const [theatres, departments, staff, admissions] = await Promise.all([
    prisma.operationTheatre.findMany({
      where: { facilityId, active: true, ...departmentFilter },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, status: true, departmentId: true, equipment: true },
    }),
    prisma.facilityDepartment.findMany({
      where: { facilityId, active: true, ...(access.departmentIds !== null ? { id: { in: access.departmentIds } } : {}) },
      orderBy: { name: "asc" },
      select: { id: true, name: true, parentId: true },
    }),
    prisma.facilityStaff.findMany({
      where: { facilityId, status: "ACTIVE", ...departmentFilter },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, facilityRole: true, specialty: true, departmentId: true, professionalTitle: true },
    }),
    prisma.admission.findMany({
      where: {
        facilityId,
        status: "ACTIVE",
        ...(access.departmentIds !== null
          ? { currentWard: { is: { departmentId: { in: access.departmentIds } } } }
          : {}),
      },
      orderBy: { admissionDate: "desc" },
      take: 500,
      select: {
        id: true, ward: true, bed: true, workingDiagnosis: true, diagnosisName: true,
        patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, bloodGroup: true } },
        currentWard: { select: { name: true } },
        currentBed: { select: { label: true } },
      },
    }),
  ]);

  return NextResponse.json({
    theatres,
    departments,
    departmentScoped: access.departmentIds !== null,
    staff: staff.map((s) => ({ ...s, surgical: ["SURGEON", "DOCTOR", "ANAESTHESIOLOGIST"].includes(s.facilityRole) || /surg|anaesth/i.test(s.specialty ?? "") })),
    patients: admissions.map((a) => ({
      admissionId: a.id,
      patientId: a.patient.id,
      caseNumber: a.patient.caseNumber,
      name: `${a.patient.firstName} ${a.patient.lastName}`,
      gender: a.patient.gender,
      dateOfBirth: a.patient.dateOfBirth,
      bloodGroup: a.patient.bloodGroup,
      ward: a.currentWard?.name ?? a.ward,
      bed: a.currentBed?.label ?? a.bed,
      diagnosis: a.workingDiagnosis ?? a.diagnosisName,
    })),
  });
});
