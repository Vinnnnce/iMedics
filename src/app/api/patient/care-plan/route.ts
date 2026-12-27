import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

export const GET = withAuth(["PATIENT"], async (req, { user }) => {
  const patient = await prisma.patient.findFirst({
    where: { userId: user.id, deletedAt: null },
    select: { id: true },
  });
  if (!patient) return NextResponse.json({ carePlans: [], tasks: [] });

  const [carePlans, tasks] = await Promise.all([
    prisma.nursingCarePlan.findMany({
      where: { patientId: patient.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, goals: true, interventions: true, status: true, createdAt: true },
    }),
    prisma.nursingTask.findMany({
      where: { patientId: patient.id, status: { in: ["DUE", "IN_PROGRESS"] } },
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      take: 100,
      select: { id: true, title: true, instructions: true, dueAt: true, status: true, completedAt: true },
    }),
  ]);

  await writeAudit({
    userId: user.id,
    actorRole: user.role,
    patientId: patient.id,
    action: "PATIENT_CARE_PLAN_VIEWED",
    resourceType: "CarePlan",
    req,
  });
  return NextResponse.json({ carePlans, tasks });
});
