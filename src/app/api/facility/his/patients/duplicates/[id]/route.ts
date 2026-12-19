import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { hasPermission, requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { decideDuplicateReview } from "@/lib/his/duplicate-review";

const bodySchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("NOT_DUPLICATE"), note: z.string().trim().max(500).optional() }),
  z.object({ decision: z.literal("CONFIRMED_DUPLICATE"), survivorPatientId: z.string().uuid(), note: z.string().trim().min(10).max(500) }),
]);

// POST /api/facility/his/patients/duplicates/[id] — decide one reviewed pair.
// Confirmed duplicates reassign core clinical relations to the surviving patient,
// soft-delete the duplicate, and retain the review as immutable provenance.
export const POST = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "REGISTER_PATIENTS", req);
  const id = parseId((await params).id);
  const body = await parseBody(req, bodySchema);
  const review = await decideDuplicateReview(access.facility.id, id, user.id, body, {
    actorMayReviewOwnFlags: hasPermission(access, "MANAGE_STAFF"),
  });
  await auditHis(access, `HIS_PATIENT_DUPLICATE_${body.decision}`, "PatientDuplicateReview", review.id, req, {
    patientId: review.patientAId, details: { patientBId: review.patientBId, survivorPatientId: review.survivorPatientId },
  });
  return NextResponse.json({ review });
});
