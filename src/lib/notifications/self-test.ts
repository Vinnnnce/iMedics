import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { renderEmail, sendEmail } from "./email";
import { isPushConfigured, sendPush } from "./push";

export type ChannelResult = "sent" | "not_configured" | "no_device" | "failed";

/** Send one harmless notification to the caller and report what each channel actually did. */
export async function sendTestNotification(user: User): Promise<{ inApp: ChannelResult; email: ChannelResult; push: ChannelResult }> {
  const notification = {
    type: "SYSTEM" as const,
    title: "Test notification",
    body: "Notifications are working on your account.",
    href: "/notifications",
    data: {},
  };
  await prisma.notification.create({
    data: { userId: user.id, type: notification.type, title: notification.title, body: notification.body, href: notification.href, data: { toast: true } },
  });
  // Synthetic accounts never reach an external provider.
  if (user.testAccountExpiresAt) return { inApp: "sent", email: "not_configured", push: "not_configured" };
  return { inApp: "sent", email: await testEmail(user.email, notification), push: await testPush(user.id, notification) };
}

async function testEmail(to: string, notification: Parameters<typeof renderEmail>[0]): Promise<ChannelResult> {
  if (!process.env.RESEND_API_KEY?.trim() || !process.env.EMAIL_FROM?.trim()) return "not_configured";
  try {
    await sendEmail({ to, ...renderEmail(notification) });
    return "sent";
  } catch {
    return "failed";
  }
}

async function testPush(userId: string, notification: Parameters<typeof sendPush>[1]): Promise<ChannelResult> {
  if (!isPushConfigured()) return "not_configured";
  if (!(await prisma.pushSubscription.count({ where: { userId } }))) return "no_device";
  return (await sendPush(userId, notification)) ? "sent" : "failed";
}
