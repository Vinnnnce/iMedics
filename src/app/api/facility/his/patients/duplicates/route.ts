import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseQuery } from "@/lib/api";
import { maskIdentifier, requireHisAccess } from "@/lib/his/access";

const querySchema = z.object({ status: z.enum(["PENDING", "NOT_DUPLICATE", "CONFIRMED_DUPLICATE"]).default("PENDING") });

const who = { id: true, caseNumber: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, phone: true, email: true } as const;

// GET /api/facility/his/patients/duplicates — possible duplicate patient records awaiting (or past) review.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireHisAccess(user, "REGISTER_PATIENTS", req);
  const { status } = parseQuery(req, querySchema);
  const reviews = await prisma.patient_duplicate_reviews.findMany({
    where: { facilityId: access.facility.id, status },
    orderBy: { detectedAt: "desc" },
    take: 200,
    include: { patientA: { select: who }, patientB: { select: who } },
  });
  const mask = <T extends { phone: string | null; email: string | null }>(p: T) => ({ ...p, phone: maskIdentifier(p.phone), email: maskIdentifier(p.email) });
  return NextResponse.json({ reviews: reviews.map((r) => ({ ...r, patientA: mask(r.patientA), patientB: mask(r.patientB) })) });
});
