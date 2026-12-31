import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { callBlockReason, JOIN_EARLY_MINUTES } from "./rules";

/** Longer than any appointment plus its grace period. */
const LOOKBACK_MS = 12 * 60 * 60_000;

/** Calls that can be joined right now. `where` carries the caller's access scope. */
export async function findOpenCalls(where: Prisma.AppointmentWhereInput, now = new Date()) {
  const nearby = await prisma.appointment.findMany({
    where: {
      AND: [where, {
        mode: "VIDEO",
        status: { in: ["CONFIRMED", "IN_PROGRESS"] },
        scheduledAt: { gte: new Date(now.getTime() - LOOKBACK_MS), lte: new Date(now.getTime() + JOIN_EARLY_MINUTES * 60_000) },
      }],
    },
    orderBy: { scheduledAt: "asc" },
    include: {
      payment: { select: { status: true } },
      patient: { select: { firstName: true, lastName: true } },
      doctor: { select: { user: { select: { name: true } } } },
    },
  });
  return (nearby ?? []).filter((appointment) => callBlockReason(appointment, now) === null);
}
