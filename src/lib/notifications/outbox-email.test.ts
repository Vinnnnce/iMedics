import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  raw: vi.fn(), execute: vi.fn(), user: vi.fn(), notification: vi.fn(), appointment: vi.fn(), clerkUser: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $queryRaw: mocks.raw, $executeRaw: mocks.execute,
  user: { findFirst: mocks.user }, notification: { findFirst: mocks.notification },
  appointment: { findFirst: mocks.appointment },
} }));
vi.mock("@clerk/nextjs/server", () => ({ clerkClient: async () => ({ users: { getUser: mocks.clerkUser } }) }));
vi.mock("./preferences", () => ({
  getPreferenceMatrix: async () => ({}),
  isChannelEnabled: (_prefs: unknown, _type: string, channel: string) => channel === "EMAIL",
}));
vi.mock("./push", () => ({ isPushConfigured: () => false, sendPush: vi.fn() }));
import { deliverPendingNotifications } from "./outbox";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("queued booking email", () => {
  it("sends the booking details and next step rather than the generic queue fallback", async () => {
    vi.stubEnv("EMAIL_INCLUDE_NOTIFICATION_DETAILS", "true");
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", "Medic1905 <sender@example.test>");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.test");
    mocks.raw.mockResolvedValue([{
      id: "job-1", owner_id: "doctor-1", title: "New booking request", href: "/doctor/booking-requests",
      event_key: "notify:APPOINTMENT:notification-1:notifications", email_done: false, push_done: true,
    }]);
    mocks.user.mockResolvedValue({
      id: "doctor-1", clerkId: "clerk-1", status: "ACTIVE", name: "Dr Example",
      email: "doctor@example.test", testAccountExpiresAt: null,
    });
    mocks.clerkUser.mockResolvedValue({ primaryEmailAddress: { emailAddress: "doctor@example.test", verification: { status: "verified" } } });
    mocks.notification.mockResolvedValue({
      body: "You have a new appointment request. Sign in to review it.",
      data: { appointmentId: "booking-1" },
    });
    mocks.appointment.mockResolvedValue({
      id: "booking-1", scheduledAt: new Date("2026-12-30T09:00:00Z"),
      durationMinutes: 30, mode: "VIDEO", status: "BOOKED", feeAmount: "5000", feeCurrency: "NGN",
      doctor: { user: { name: "Dr Example" } },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await deliverPendingNotifications()).toEqual({ attempted: 1, completed: 1 });
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.from).toBe("Medic1905 Notifications <notification@example.test>");
    expect(payload.text).toContain("Hello Dr Example");
    expect(payload.text).toContain("new appointment request");
    expect(payload.text).toContain("30 Dec 2026, 10:00 (WAT, UTC+01:00)");
    expect(payload.text).toContain("Current status: booked");
    expect(payload.text).toContain("Booking reference: booking-1");
    expect(payload.text).toContain("5,000.00");
    expect(payload.text).toContain("https://app.example.test/doctor/booking-requests");
    expect(payload.text).not.toContain("You have an update in your secure account");
  });
});
