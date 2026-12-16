import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { badRequest, conflict, notFound } from "@/lib/errors";

/**
 * Governed duplicate review for the master patient index (blueprint §4, §16, decision D3).
 *
 * Possible duplicates that staff acknowledge at registration are recorded as an ordered pair. A reviewer
 * then decides: NOT_DUPLICATE, or CONFIRMED_DUPLICATE naming the record that survives. Decisions are
 * final and attributable (enforced by the database). Nothing here merges or alters clinical records.
 */
export interface FlaggedMatch { id: string; score: number; reasons: string[] }

/** A pair is always stored with the smaller id first, so (a,b) and (b,a) are the same review. */
export function orderedPair(x: string, y: string): [string, string] {
  if (x === y) throw badRequest("A patient cannot be a duplicate of itself");
  return x < y ? [x, y] : [y, x];
}

export type Decision =
  | { decision: "NOT_DUPLICATE"; note?: string }
  | { decision: "CONFIRMED_DUPLICATE"; survivorPatientId: string; note: string };

/** Pure rules for a decision, so they can be tested without a database. */
export function validateDecision(pair: readonly [string, string], input: Decision): void {
  if (input.decision === "CONFIRMED_DUPLICATE") {
    if (!pair.includes(input.survivorPatientId)) throw badRequest("The surviving record must be one of the two records under review");
    if (input.note.trim().length < 10) throw badRequest("Explain why these are the same person (at least 10 characters)");
  }
}

/** Called inside the registration transaction for each possible duplicate staff acknowledged. */
export async function recordDuplicateReviews(
  tx: Prisma.TransactionClient,
  facilityId: string,
  newPatientId: string,
  matches: readonly FlaggedMatch[],
  detectedById: string,
) {
  if (matches.length === 0) return;
  await tx.patient_duplicate_reviews.createMany({
    data: matches.map((m) => {
      const [patientAId, patientBId] = orderedPair(newPatientId, m.id);
      return { facilityId, patientAId, patientBId, score: Math.min(1, Math.max(0, m.score)).toFixed(3), reasons: m.reasons.slice(0, 12), detectedById };
    }),
    skipDuplicates: true,
  });
}

export async function decideDuplicateReview(
  facilityId: string,
  reviewId: string,
  actorId: string,
  input: Decision,
  opts: { actorMayReviewOwnFlags: boolean },
) {
  return prisma.$transaction(async (tx) => {
    const review = await tx.patient_duplicate_reviews.findFirst({ where: { id: reviewId, facilityId } });
    if (!review) throw notFound("Duplicate review not found");
    if (review.status !== "PENDING") throw conflict("This review has already been decided");
    if (review.detectedById === actorId && !opts.actorMayReviewOwnFlags) {
      throw badRequest("A different staff member must review a duplicate you flagged");
    }
    validateDecision([review.patientAId, review.patientBId], input);
    return tx.patient_duplicate_reviews.update({
      where: { id: reviewId },
      data: {
        status: input.decision, decidedById: actorId, decidedAt: new Date(), decisionNote: input.note?.trim() || null,
        survivorPatientId: input.decision === "CONFIRMED_DUPLICATE" ? input.survivorPatientId : null,
      },
    });
  });
}
