import { withAuth } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { deliveryBacklog } from "@/lib/notifications/outbox";
import { requireAdminPermission } from "@/lib/superadmin/access";

/** Operational counts only. Never returns recipient addresses, device keys, or message payloads. */
export const GET = withAuth(["ADMIN"], async (_req, { user }) => {
  await requireAdminPermission(user, "SYSTEM_HEALTH", "VIEW");
  const delivery = await deliveryBacklog();
  await prisma.auditLog.create({ data: {
    userId: user.id, actorRole: user.role, action: "NOTIFICATION_HEALTH_READ", resourceType: "NotificationDelivery",
  } });
  return Response.json({
    outboxInstalled: delivery.installed,
    emailConfigured: Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()),
    emailApiKeyConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
    emailSenderConfigured: Boolean(process.env.EMAIL_FROM?.trim()),
    pushConfigured: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    pending: delivery.pending, exhausted: delivery.exhausted,
  });
});
