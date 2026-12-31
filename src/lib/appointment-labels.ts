import type { AppointmentMode } from "@prisma/client";

export const APPOINTMENT_MODE_LABEL: Record<AppointmentMode, string> = {
  VIDEO: "Video consultation",
  CHAT: "Chat consultation",
  IN_PERSON: "In person",
};
