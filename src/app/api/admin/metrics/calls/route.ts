import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { callMetrics, doctorMissed } from "@/lib/calls/metrics";
import { callWindow } from "@/lib/calls/rules";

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
      id: true,
      scheduledAt: true,
      durationMinutes: true,
      status: true,
      payment: { select: { id: true } },
      doctor: { select: { user: { select: { name: true } } } },
      callSession: { select: { endedAt: true, events: { select: { type: true, participant: true, occurredAt: true } } } },
    },
  });
  const calls = appointments.map((a) => ({
    source: a,
    scheduledAt: a.scheduledAt,
    completed: a.status === "COMPLETED",
    paid: Boolean(a.payment),
    endedAt: a.callSession?.endedAt ?? null,
    events: a.callSession?.events ?? [],
  }));

  return NextResponse.json({
    days,
    ...callMetrics(calls),
    // Money is never moved automatically: an administrator reviews each one.
    needsReview: calls
      .filter((c) => doctorMissed(c, callWindow(c.source).closesAt, now))
      .map((c) => ({ appointmentId: c.source.id, paymentId: c.source.payment?.id ?? null, scheduledAt: c.scheduledAt, doctor: c.source.doctor.user.name })),
  });
});
