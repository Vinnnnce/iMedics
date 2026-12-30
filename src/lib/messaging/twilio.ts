import type { ReminderChannel } from "@prisma/client";
import { ApiError } from "@/lib/errors";
import { twilioClient } from "@/lib/twilio-config";
import type { MessagingProvider } from "./provider";

/** Channels whose sender has been approved and configured. */
export function availableChannels(): ReminderChannel[] {
  if (!process.env.TWILIO_VERIFY_SERVICE_SID) return [];
  const channels: ReminderChannel[] = [];
  if (process.env.TWILIO_SMS_FROM) channels.push("SMS");
  if (process.env.TWILIO_WHATSAPP_FROM && process.env.TWILIO_WHATSAPP_TEMPLATE_SID) channels.push("WHATSAPP");
  return channels;
}

function verifyService() {
  const sid = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!sid) throw new ApiError(503, "Phone verification is not configured yet");
  return twilioClient().verify.v2.services(sid);
}

export function getMessagingProvider(): MessagingProvider {
  return {
    async send({ channel, to, body, variables }) {
      if (!availableChannels().includes(channel)) throw new ApiError(503, `${channel} is not configured`);
      await twilioClient().messages.create(
        channel === "SMS"
          ? { from: process.env.TWILIO_SMS_FROM, to, body }
          : {
              from: `whatsapp:${process.env.TWILIO_WHATSAPP_FROM}`,
              to: `whatsapp:${to}`,
              contentSid: process.env.TWILIO_WHATSAPP_TEMPLATE_SID,
              contentVariables: JSON.stringify(variables),
            },
      );
    },
    async startVerification(phone) {
      await verifyService().verifications.create({ to: phone, channel: "sms" });
    },
    async checkVerification(phone, code) {
      try {
        const check = await verifyService().verificationChecks.create({ to: phone, code });
        return check.status === "approved";
      } catch (error) {
        if ((error as { status?: number }).status === 404) return false; // expired or already used
        throw error;
      }
    },
  };
}
