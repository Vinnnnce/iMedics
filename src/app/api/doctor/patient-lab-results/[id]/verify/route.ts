import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { queueNotification } from "@/lib/notifications/service";
import { labValueSchema, toLabValueRow } from "@/lib/documents/lab-values";
import { requirePendingPatientResult } from "@/lib/documents/patient-result-access";
import { closeExternalItem } from "@/lib/investigations/external";

const schema = z.object({
  reason: z.string().trim().max(1000).optional(),
  /** The values as the clinician checked them; replaces what was submitted. */
  values: z.array(labValueSchema).min(1).max(200).optional(),
  investigationItemId: z.string().uuid().optional(),
});

export const POST = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const data = await parseBody(req, schema);
  const result = await requirePendingPatientResult(user, parseId((await params).id));
  const existing = await prisma.labResultValue.count({ where: { resultId: result.id } });
  if (!data.values && existing === 0) throw badRequest("Add the checked values before verifying");

  await prisma.$transaction(async (tx) => {
    const updated = await tx.labResult.updateMany({
      where: { id: result.id, status: "PENDING" },
      data: { status: "VERIFIED", verifiedById: user.id, verifiedAt: new Date(), investigationItemId: data.investigationItemId },
    });
    if (updated.count !== 1) throw conflict("This laboratory result was just updated");
    if (data.values) {
      await tx.labResultValue.deleteMany({ where: { resultId: result.id } });
      await tx.labResultValue.createMany({ data: data.values.map((row) => ({ ...toLabValueRow(row), resultId: result.id })) });
    }
    if (data.investigationItemId) await closeExternalItem(tx, data.investigationItemId, result.patientId, user.id);
  });

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: result.patientId,
    action: "PATIENT_LAB_RESULT_VERIFIED",
    resourceType: "LabResult",
    resourceId: result.id,
    details: { reason: data.reason, valuesChecked: data.values?.length, investigationItemId: data.investigationItemId },
    req,
  });
  await queueNotification(result.patient.userId, { kind: "RESULTS_AVAILABLE", analysisId: result.id });
  return NextResponse.json({ verified: true });
});
