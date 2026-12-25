import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";

export const GET = withAuth(["DOCTOR"], async (_req, { user }) => {
  const doctor = await getVerifiedDoctorProfile(user);
  const assignments = await prisma.patientAssignment.findMany({
    where: { doctorId: doctor.id, status: "ACTIVE" },
    select: { patientId: true },
  });
  const patientIds = assignments.map((assignment) => assignment.patientId);
  const results = await patientIds.length
    ? await prisma.labResult.findMany({
        where: {
          patientId: { in: patientIds },
          status: "PENDING",
          uploadedBy: { role: "PATIENT" },
        },
        orderBy: { testDate: "desc" },
        take: 100,
        include: {
          patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true } },
          values: { orderBy: { name: "asc" } },
          files: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } },
        },
      })
    : [];
  return NextResponse.json({ results });
});
