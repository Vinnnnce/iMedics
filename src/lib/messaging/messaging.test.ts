import { describe, expect, it } from "vitest";
import { phoneSchema } from "./phone";
import { reminderMessage } from "./appointment-reminders";

describe("phone numbers", () => {
  it("converts local Nigerian numbers to E.164 and rejects junk", () => {
    expect(phoneSchema.parse("0803 123 4567")).toBe("+2348031234567");
    expect(phoneSchema.parse("+44 7700 900123")).toBe("+447700900123");
    expect(phoneSchema.safeParse("12345").success).toBe(false);
  });
});

describe("reminderMessage", () => {
  it("carries only the time and a sign-in link", () => {
    const { body } = reminderMessage(new Date("2026-01-05T09:00:00Z"), "https://example.test/");
    expect(body).toMatch(/^Medic1905 reminder: you have an appointment on .+ \(WAT\)\. Sign in: https:\/\/example\.test\/appointments$/);
    expect(body).toContain("10:00");
  });
});
