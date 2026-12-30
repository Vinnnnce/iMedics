import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseBody, parseQuery } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { badRequest } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { codeSchema, phoneSchema } from "@/lib/messaging/phone";
import { availableChannels, getMessagingProvider } from "@/lib/messaging/twilio";

const channelSchema = z.enum(["SMS", "WHATSAPP"]);
const limit = { scope: "phone-reminders", limit: 8, windowSeconds: 10 * 60 };

export const GET = withAuth(["PATIENT", "DOCTOR"], async (_req, { user }) => {
  const subscriptions = await prisma.reminderSubscription.findMany({ where: { userId: user.id }, select: { channel: true, phone: true } });
  return NextResponse.json({ available: availableChannels(), subscriptions });
});

// Step 1: send a one-time code to the number.
export const POST = withAuth(["PATIENT", "DOCTOR"], async (req) => {
  const { phone } = await parseBody(req, z.object({ phone: phoneSchema }));
  await getMessagingProvider().startVerification(phone);
  return NextResponse.json({ phone });
}, { rateLimit: limit });

// Step 2: the code proves ownership; saving it is the opt-in.
export const PUT = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  const { phone, code, channel } = await parseBody(req, z.object({ phone: phoneSchema, code: codeSchema, channel: channelSchema }));
  if (!availableChannels().includes(channel)) throw badRequest("That reminder channel is not available");
  if (!(await getMessagingProvider().checkVerification(phone, code))) throw badRequest("That code is wrong or has expired");

  const data = { phone, verifiedAt: new Date() };
  await prisma.reminderSubscription.upsert({
    where: { userId_channel: { userId: user.id, channel } },
    create: { userId: user.id, channel, ...data },
    update: data,
  });
  await writeAudit({ userId: user.id, actorRole: user.role, action: "PHONE_REMINDERS_ENABLED", resourceType: "reminder_subscriptions", resourceId: user.id, req });
  return NextResponse.json({ channel, phone });
}, { rateLimit: limit });

export const DELETE = withAuth(["PATIENT", "DOCTOR"], async (req, { user }) => {
  const { channel } = parseQuery(req, z.object({ channel: channelSchema }));
  await prisma.reminderSubscription.deleteMany({ where: { userId: user.id, channel } });
  await writeAudit({ userId: user.id, actorRole: user.role, action: "PHONE_REMINDERS_DISABLED", resourceType: "reminder_subscriptions", resourceId: user.id, req });
  return NextResponse.json({ channel });
});
