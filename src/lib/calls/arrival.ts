import { prisma } from "@/lib/prisma";
import { queueNotification } from "@/lib/notifications/service";

/** Rejoining after a dropped connection should not ping the other person again. */
const QUIET_MS = 15 * 60_000;

/** Tell the other participant someone is in the call. Never blocks joining. */
export async function announceArrival(recipientUserId: string | null, appointmentId: string): Promise<void> {
  if (!recipientUserId) return;
  try {
    const recent = await prisma.notification.findFirst({
      where: {
        userId: recipientUserId,
        createdAt: { gt: new Date(Date.now() - QUIET_MS) },
        AND: [{ data: { path: ["event"], equals: "CALL_WAITING" } }, { data: { path: ["appointmentId"], equals: appointmentId } }],
      },
      select: { id: true },
    });
    if (!recent) await queueNotification(recipientUserId, { kind: "CALL_WAITING", appointmentId });
  } catch (error) {
    console.error("Call arrival notification failed", { name: error instanceof Error ? error.name : "unknown" });
  }
}
