import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { CARE_TEAM_ROLES, careTeamRoleProblem } from "@/lib/icu/rules";

const addSchema = z.object({ staffId: z.string().uuid(), role: z.enum(CARE_TEAM_ROLES), responsibility: z.enum(["ATTENDING", "PRIMARY", "SUPPORTING", "ON_CALL"]).default("SUPPORTING") });
const endSchema = z.object({ memberId: z.string().uuid() });

// POST — add a clinician to the patient's ICU care team (role must match their hospital role; physicians must hold a verified licence).
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_STAFF", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, addSchema);
  const admission = await prisma.icuAdmission.findFirst({ where: { id, facilityId: access.facility.id, status: { in: ["ACTIVE", "STEP_DOWN_PLANNED"] } }, select: { id: true, unitId: true } });
  if (!admission) throw notFound("Active ICU admission not found");
  const staff = await prisma.facilityStaff.findFirst({ where: { id: body.staffId, facilityId: access.facility.id, status: "ACTIVE" }, select: { id: true, facilityRole: true, credentials: { select: { type: true, verificationStatus: true, expiryDate: true } } } });
  if (!staff) throw notFound("Staff member not found in this facility");
  const problem = careTeamRoleProblem(body.role, staff.facilityRole);
  if (problem) throw badRequest(problem);
  const needsLicence = ["INTENSIVIST", "ANAESTHESIOLOGIST", "CRITICAL_CARE_PHYSICIAN"].includes(body.role) ? "MEDICAL_LICENCE" : body.role === "ICU_NURSE" ? "NURSING_LICENCE" : null;
  if (needsLicence && !staff.credentials.some((c) => c.type === needsLicence && c.verificationStatus === "VERIFIED" && (!c.expiryDate || c.expiryDate > new Date()))) throw badRequest("A verified, unexpired professional licence is required for this role");
  const member = await prisma.icuCareTeamMember.create({ data: { facilityId: access.facility.id, unitId: admission.unitId, icuAdmissionId: id, staffId: staff.id, role: body.role, responsibility: body.responsibility, onCall: body.responsibility === "ON_CALL", assignedById: user.id } });
  await auditHis(access, "ICU_CARE_TEAM_ADDED", "IcuCareTeamMember", member.id, req, { details: { role: body.role } });
  return NextResponse.json({ member }, { status: 201 });
});

// DELETE — end a care-team assignment (history is kept).
export const DELETE = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_STAFF", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const { memberId } = await parseBody(req, endSchema);
  const { count } = await prisma.icuCareTeamMember.updateMany({ where: { id: memberId, icuAdmissionId: id, facilityId: access.facility.id, endsAt: null }, data: { endsAt: new Date() } });
  if (!count) throw notFound("Active care-team assignment not found");
  await auditHis(access, "ICU_CARE_TEAM_ENDED", "IcuCareTeamMember", memberId, req, {});
  return NextResponse.json({ ok: true });
});
