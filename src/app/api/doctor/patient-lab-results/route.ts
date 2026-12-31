import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { openExternalItems } from "@/lib/investigations/external";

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
  const openRequests = await prisma.investigation_order_items.findMany({
    where: openExternalItems(patientIds),
    select: { id: true, name_snapshot: true, investigation_orders: { select: { patient_id: true, order_number: true } } },
  });
  return NextResponse.json({
    results: results.map((result) => ({
      ...result,
      openRequests: openRequests
        .filter((item) => item.investigation_orders.patient_id === result.patientId)
        .map((item) => ({ id: item.id, label: `${item.name_snapshot} (${item.investigation_orders.order_number})` })),
    })),
  });
});
