import type { ReminderChannel } from "@prisma/client";

export interface TextMessage {
  channel: ReminderChannel;
  to: string;
  /** SMS text. WhatsApp uses an approved template filled from `variables`. */
  body: string;
  variables: Record<string, string>;
}

export interface MessagingProvider {
  send(message: TextMessage): Promise<void>;
  startVerification(phone: string): Promise<void>;
  checkVerification(phone: string, code: string): Promise<boolean>;
}
