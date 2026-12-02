import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { approvalProblem } from "@/lib/icu/rules";

const schema = z.object({ action: z.enum(["APPROVE", "RETIRE"]), reason: z.string().trim().max(300).optional() });

// PATCH — a different person approves a draft (dual control), or a rule is retired. Editing an approved rule is a NEW draft (new version).
export const PATCH = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const id = parseId((await params).id);
  const body = await parseBody(req, schema);
  const rule = await prisma.icuAlertRule.findFirst({ where: { id, facilityId: access.facility.id } });
  if (!rule) throw notFound("Rule not found");
  if (body.action === "APPROVE") {
    const problem = approvalProblem(rule, user.id);
    if (problem) throw conflict(problem);
    const { count } = await prisma.icuAlertRule.updateMany({ where: { id, status: "DRAFT" }, data: { status: "APPROVED", approvedById: user.id, approvedAt: new Date() } });
    if (!count) throw conflict("This rule was just changed by someone else");
  } else {
    if (rule.status === "RETIRED") throw conflict("Already retired");
    if (!body.reason) throw badRequest("A reason is required to retire a rule");
    await prisma.icuAlertRule.update({ where: { id }, data: { status: "RETIRED" } });
  }
  await auditHis(access, body.action === "APPROVE" ? "ICU_RULE_APPROVED" : "ICU_RULE_RETIRED", "IcuAlertRule", id, req, { details: { version: rule.version, reason: body.reason ?? null } });
  return NextResponse.json({ ok: true });
});
