import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";

// GET /api/patient/pharmacies — verified, published pharmacies a prescription can be sent to.
export const GET = withAuth(["PATIENT"], async () => {
  const pharmacies = await prisma.labStaffProfile.findMany({
    where: { kind: "PHARMACY", verificationStatus: "VERIFIED", isPublished: true },
    orderBy: { laboratoryName: "asc" },
    take: 100,
    select: { id: true, laboratoryName: true },
  });
  return NextResponse.json({ pharmacies });
});
