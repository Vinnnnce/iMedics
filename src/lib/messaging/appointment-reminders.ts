import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime } from "@/lib/format";
import { safeErrorMetadata } from "@/lib/safe-error";
import { availableChannels, getMessagingProvider } from "./twilio";

/** Date, time and a sign-in link only: never a specialty, reason or other health detail. */
export function reminderMessage(scheduledAt: Date, appUrl: string) {
  const when = `${formatClinicDateTime(scheduledAt)} (WAT)`;
  const link = `${appUrl.replace(/\/$/, "")}/appointments`;
  return { body: `Medic1905 reminder: you have an appointment on ${when}. Sign in: ${link}`, variables: { "1": when, "2": link } };
}

/** Best effort: a phone failure never blocks email, push or the next appointment. */
export async function sendPhoneReminders(appointment: { id: string; scheduledAt: Date }, userIds: (string | null)[], window: string) {
  const channels = availableChannels();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!channels.length || !appUrl) return;

  const subscriptions = await prisma.reminderSubscription.findMany({
    where: {
      userId: { in: userIds.filter((id): id is string => Boolean(id)) },
      channel: { in: channels },
      user: { status: "ACTIVE", deletedAt: null, testAccountExpiresAt: null },
    },
  });
  for (const { userId, channel, phone } of subscriptions) {
    try {
      const delivery = await prisma.reminderDelivery.create({
        data: { appointmentId: appointment.id, userId, channel, window, scheduledAt: appointment.scheduledAt },
      });
      await getMessagingProvider().send({ channel, to: phone, ...reminderMessage(appointment.scheduledAt, appUrl) });
      await prisma.reminderDelivery.update({ where: { id: delivery.id }, data: { sentAt: new Date() } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      console.error("Phone reminder failed", safeErrorMetadata(error));
    }
  }
}
