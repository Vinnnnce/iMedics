import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { COMPARATORS, RULE_KINDS, SEVERITIES } from "@/lib/icu/rules";

const schema = z.object({
  name: z.string().trim().min(3).max(120), kind: z.enum(RULE_KINDS).default("THRESHOLD"), parameter: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/, "Use a parameter name such as map, heartRate, spo2"),
  comparator: z.enum(COMPARATORS), threshold: z.number().finite(), windowMinutes: z.number().int().min(0).max(1440).nullish(), severity: z.enum(SEVERITIES),
  unitId: z.string().uuid().nullish(), escalateAfterMinutes: z.number().int().min(1).max(1440).nullish(), snoozeMinutes: z.number().int().min(1).max(240).nullish(),
  routeRole: z.string().trim().max(28).nullish(), rationale: z.string().trim().min(10, "Record the clinical rationale / source for this rule").max(500),
}).refine((v) => v.kind !== "MISSING" || (v.windowMinutes ?? 0) > 0, { message: "A MISSING rule needs a window", path: ["windowMinutes"] });

// GET — the hospital's governed rule set (none exist until clinical governance creates them).
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  return NextResponse.json({ rules: await prisma.icuAlertRule.findMany({ where: { facilityId: access.facility.id }, orderBy: [{ status: "asc" }, { name: "asc" }] }), note: "No clinical thresholds are pre-configured. Each rule must be created by your clinical governance team and approved by a second person." });
});

// POST — draft a rule. It does nothing until a different person approves it.
export const POST = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "MANAGE_HOSPITAL_SETTINGS", req, ["HOSPITAL"]);
  const body = await parseBody(req, schema);
  if (body.unitId && !await prisma.icuUnit.findFirst({ where: { id: body.unitId, facilityId: access.facility.id }, select: { id: true } })) throw notFound("ICU unit not found");
  const rule = await prisma.icuAlertRule.create({ data: { facilityId: access.facility.id, name: body.name, kind: body.kind, parameter: body.parameter, comparator: body.comparator, threshold: body.threshold, windowMinutes: body.windowMinutes ?? null, severity: body.severity, unitId: body.unitId ?? null, escalateAfterMinutes: body.escalateAfterMinutes ?? null, snoozeMinutes: body.snoozeMinutes ?? null, routeRole: body.routeRole ?? null, rationale: body.rationale, createdById: user.id } });
  await auditHis(access, "ICU_RULE_DRAFTED", "IcuAlertRule", rule.id, req, { details: { name: body.name, parameter: body.parameter } });
  return NextResponse.json({ rule }, { status: 201 });
});
