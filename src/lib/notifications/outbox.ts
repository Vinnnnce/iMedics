import { randomUUID } from "node:crypto";
import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getPreferenceMatrix, isChannelEnabled } from "./preferences";
import { emailDeliveryErrorMetadata, renderEmail, sendEmail, type EmailSender } from "./email";
import { notificationEmailOptions } from "./email-details";
import { isPushConfigured, sendPush } from "./push";
import type { RenderedNotification } from "./events";
import { safeNotificationHref } from "./safe-href";

export async function hasNotificationOutbox(): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ installed: string | null }[]>`
    SELECT to_regclass('public.workspace_delivery')::text AS installed`;
  return Boolean(rows[0]?.installed);
}

/** Emails and push messages still waiting, and those that ran out of retries. Counts only. */
export async function deliveryBacklog() {
  const installed = await hasNotificationOutbox();
  const rows = installed ? await prisma.$queryRaw<{ pending: bigint; exhausted: bigint }[]>`
    SELECT count(*) FILTER (WHERE attempts < 5) AS pending,
      count(*) FILTER (WHERE attempts >= 5) AS exhausted
    FROM workspace_delivery WHERE NOT email_done OR NOT push_done` : [];
  return { installed, pending: Number(rows[0]?.pending ?? 0), exhausted: Number(rows[0]?.exhausted ?? 0) };
}

/** Reuse the checked-in delivery table; never creates or migrates a database. */
export async function persistQueuedNotification(userId: string, notification: RenderedNotification, toast: boolean, sender?: EmailSender) {
  await prisma.$transaction((tx) => persistQueuedNotificationInTransaction(tx, userId, notification, toast, sender));
}

/** A clinical transition can enlist delivery persistence in its own commit. */
export async function persistQueuedNotificationInTransaction(tx: Prisma.TransactionClient, userId: string, notification: RenderedNotification, toast: boolean, sender?: EmailSender) {
  const id = randomUUID();
    await tx.notification.create({ data: {
      id, userId, type: notification.type, title: notification.title, body: notification.body,
      href: notification.href, data: { ...notification.data, toast },
    } });
    await tx.$executeRaw`INSERT INTO workspace_delivery(id, owner_id, event_key, title, href)
      VALUES(${randomUUID()}::uuid, ${userId}::uuid, ${`notify:${notification.type}:${id}${sender ? `:${sender}` : ""}`}, ${notification.title}, ${notification.href})`;
}

function deliverySender(eventKey: string): EmailSender | undefined {
  if (!eventKey.startsWith("notify:")) return undefined;
  const sender = eventKey.split(":")[3];
  if (sender === undefined) return undefined;
  if (sender === "notifications" || sender === "support" || sender === "security" || sender === "billing" || sender === "facilities") return sender;
  throw new Error("Invalid notification sender category");
}

export function deliveryType(eventKey: string): NotificationType {
  if (eventKey.startsWith("critical:")) return "LAB_RESULT";
  const type = eventKey.split(":")[1];
  if (eventKey.startsWith("notify:") && ["APPOINTMENT", "MESSAGE", "PAYMENT", "LAB_RESULT", "PRESCRIPTION", "SYSTEM", "CLINICAL_DOCUMENT"].includes(type)) return type as NotificationType;
  return "APPOINTMENT";
}

interface Delivery {
  id: string; owner_id: string; title: string; href: string; event_key: string;
  email_done: boolean; push_done: boolean;
}

async function savedEmailNotification(job: Delivery, fallback: RenderedNotification): Promise<RenderedNotification> {
  if (!job.event_key.startsWith("notify:")) return fallback;
  const notificationId = job.event_key.split(":")[2];
  if (!notificationId) throw new Error("Missing queued notification reference");
  const stored = await prisma.notification.findFirst({
    where: { id: notificationId, userId: job.owner_id },
    select: { body: true, data: true },
  });
  if (!stored) {
    console.warn("Queued notification content unavailable");
    return fallback;
  }
  const data: Record<string, string> = {};
  if (stored.data && typeof stored.data === "object" && !Array.isArray(stored.data)) {
    for (const [key, value] of Object.entries(stored.data)) {
      if (typeof value === "string") data[key] = value;
    }
  }
  return { ...fallback, body: stored.body ?? fallback.body, data };
}

/** Leased, bounded, at-least-once delivery. A scheduler recovers interrupted sends. */
export async function deliverPendingNotifications(ownerId?: string) {
  const jobs = await prisma.$queryRaw<Delivery[]>`
    UPDATE workspace_delivery SET lease_until = now() + interval '5 minutes', attempts = attempts + 1
    WHERE id IN (SELECT id FROM workspace_delivery WHERE (NOT email_done OR NOT push_done) AND attempts < 5
      AND (${ownerId ?? null}::uuid IS NULL OR owner_id = ${ownerId ?? null}::uuid)
      AND (lease_until IS NULL OR lease_until < now()) ORDER BY lease_until NULLS FIRST, created_at LIMIT 100 FOR UPDATE SKIP LOCKED)
    RETURNING id, owner_id, title, href, event_key, email_done, push_done`;
  let completed = 0;
  for (const job of jobs) {
    try {
      const user = await prisma.user.findFirst({
        where: { id: job.owner_id, status: "ACTIVE", deletedAt: null }, select: { id: true, clerkId: true, email: true, name: true, status: true, testAccountExpiresAt: true },
      });
      if (!user || user.testAccountExpiresAt) {
        await prisma.$executeRaw`UPDATE workspace_delivery SET email_done = true, push_done = true WHERE id = ${job.id}::uuid`;
        continue;
      }
      const type = deliveryType(job.event_key);
      const notification: RenderedNotification = {
        type, title: job.title, body: "You have an update in your secure account. Sign in to view it.",
        href: safeNotificationHref(job.href), data: {},
      };
      const prefs = await getPreferenceMatrix(job.owner_id);
      let emailDone = job.email_done, pushDone = job.push_done;
      let blocked = false, failed = false;
      if (!emailDone) {
        if (!isChannelEnabled(prefs, type, "EMAIL")) emailDone = true;
        else if (!process.env.RESEND_API_KEY?.trim() || !process.env.EMAIL_FROM?.trim()) {
          blocked = true;
          console.warn("Notification email delivery blocked", {
            reason: !process.env.RESEND_API_KEY?.trim() ? "missing_api_key" : "missing_sender",
          });
        }
        else {
          try {
            const emailNotification = await savedEmailNotification(job, notification);
            const sender = deliverySender(job.event_key);
            const options = await notificationEmailOptions(user, emailNotification, sender);
            const mail = renderEmail(emailNotification, options);
            await sendEmail({ to: user.email, ...mail, sender: sender ?? mail.sender, idempotencyKey: job.id });
            emailDone = true;
          }
          catch (error) {
            failed = true;
            console.error("Notification email delivery failed", emailDeliveryErrorMetadata(error));
          }
        }
      }
      if (!pushDone) {
        if (!isChannelEnabled(prefs, type, "PUSH")) pushDone = true;
        else if (!isPushConfigured()) blocked = true;
        // Nothing to deliver to. Waiting would pile up jobs that crowd out real ones, then burst on enrolment.
        else if (!await prisma.pushSubscription.count({ where: { userId: job.owner_id } })) pushDone = true;
        else {
          try { pushDone = await sendPush(job.owner_id, notification); if (!pushDone) failed = true; }
          catch { failed = true; }
        }
      }
      await prisma.$executeRaw`UPDATE workspace_delivery SET email_done = ${emailDone}, push_done = ${pushDone},
        attempts = attempts - ${blocked && !failed ? 1 : 0}, lease_until = now() + interval '5 minutes' WHERE id = ${job.id}::uuid`;
      if (emailDone && pushDone) completed++;
    } catch {
      console.error("Notification delivery job failed", { jobId: job.id });
    }
  }
  return { attempted: jobs.length, completed };
}
