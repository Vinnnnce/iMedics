import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { callMetrics } from "@/lib/calls/metrics";

const querySchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });

export const GET = withAuth(["ADMIN"], async (req) => {
  const { days } = parseQuery(req, querySchema);
  const now = new Date();
  const appointments = await prisma.appointment.findMany({
    where: {
      mode: "VIDEO",
      status: { in: ["CONFIRMED", "IN_PROGRESS", "COMPLETED", "NO_SHOW"] },
      scheduledAt: { gte: new Date(now.getTime() - days * 86_400_000), lt: now },
      OR: [{ payment: null }, { payment: { status: "SUCCESSFUL" } }],
    },
    select: {
      scheduledAt: true,
      status: true,
      callSession: { select: { endedAt: true, events: { select: { type: true, participant: true, occurredAt: true } } } },
    },
  });
  return NextResponse.json({
    days,
    ...callMetrics(appointments.map((a) => ({
      scheduledAt: a.scheduledAt,
      completed: a.status === "COMPLETED",
      endedAt: a.callSession?.endedAt ?? null,
      events: a.callSession?.events ?? [],
    }))),
  });
});
