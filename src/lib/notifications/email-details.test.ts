import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  appointment: vi.fn(), booking: vi.fn(), payment: vi.fn(), subscription: vi.fn(),
  facility: vi.fn(), facilitySubscription: vi.fn(), credential: vi.fn(), clerkUser: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ clerkClient: async () => ({ users: { getUser: mocks.clerkUser } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  appointment: { findFirst: mocks.appointment },
  facilityBooking: { findFirst: mocks.booking },
  payment: { findFirst: mocks.payment },
  staffCredential: { findFirst: mocks.credential },
  doctorSubscription: { findFirst: mocks.subscription },
  labStaffProfile: { findFirst: mocks.facility },
  facilitySubscription: { findUnique: mocks.facilitySubscription },
} }));
import { notificationEmailDetails, notificationEmailOptions } from "./email-details";
import { renderEmail } from "./email";
import { renderNotification } from "./events";

describe("notification email details", () => {
  const recipient = { id: "doctor-1", name: "Doctor", email: "doctor@example.test", clerkId: "clerk-1", status: "ACTIVE" };
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("keeps details disabled unless explicitly enabled for the environment", async () => {
    vi.stubEnv("EMAIL_INCLUDE_NOTIFICATION_DETAILS", "");
    const notification = renderNotification({ kind: "APPOINTMENT_REQUESTED", appointmentId: "booking-1" }, "DOCTOR");
    expect(await notificationEmailOptions(recipient, notification)).toEqual({});
    expect(mocks.appointment).not.toHaveBeenCalled();
    expect(mocks.clerkUser).not.toHaveBeenCalled();
    vi.stubEnv("EMAIL_INCLUDE_NOTIFICATION_DETAILS", "true");
    mocks.appointment.mockResolvedValue(null);
    mocks.clerkUser.mockResolvedValue({ primaryEmailAddress: { emailAddress: "doctor@example.test", verification: { status: "verified" } } });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await notificationEmailOptions(recipient, notification)).toEqual({ recipientName: "Doctor", details: [] });
    expect(mocks.appointment).toHaveBeenCalledOnce();
    warning.mockRestore();
  });

  it.each([
    { emailAddress: "doctor@example.test", verification: { status: "unverified" } },
    { emailAddress: "other@example.test", verification: { status: "verified" } },
  ])("does not include details for an unverified or mismatched email", async (primaryEmailAddress) => {
    vi.stubEnv("EMAIL_INCLUDE_NOTIFICATION_DETAILS", "true");
    mocks.clerkUser.mockResolvedValue({ primaryEmailAddress });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notification = renderNotification({ kind: "APPOINTMENT_REQUESTED", appointmentId: "booking-1" }, "DOCTOR");
    expect(await notificationEmailOptions(recipient, notification)).toEqual({});
    expect(mocks.appointment).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it("surfaces Clerk lookup failures instead of sending detailed content", async () => {
    vi.stubEnv("EMAIL_INCLUDE_NOTIFICATION_DETAILS", "true");
    mocks.clerkUser.mockRejectedValue(new Error("Clerk unavailable"));
    const notification = renderNotification({ kind: "APPOINTMENT_REQUESTED", appointmentId: "booking-1" }, "DOCTOR");
    await expect(notificationEmailOptions(recipient, notification)).rejects.toThrow("Clerk unavailable");
    expect(mocks.appointment).not.toHaveBeenCalled();
  });

  it("renders a doctor's booking with authorised operational details, not clinical notes", async () => {
    mocks.appointment.mockResolvedValue({
      id: "booking-1", scheduledAt: new Date("2026-12-30T09:00:00Z"),
      durationMinutes: 30, mode: "VIDEO", status: "BOOKED", feeAmount: "5000", feeCurrency: "NGN",
      doctor: { user: { name: "Dr <Example>" } },
      reason: "private clinical detail", notes: "private note",
    });
    const notification = renderNotification({ kind: "APPOINTMENT_REQUESTED", appointmentId: "booking-1" }, "DOCTOR");
    const details = await notificationEmailDetails("doctor-1", notification);
    const mail = renderEmail(notification, { recipientName: "Dr Example", details });
    expect(mocks.appointment.mock.calls[0][0].where.OR).toEqual([
      { patient: { userId: "doctor-1" } }, { doctor: { userId: "doctor-1" } },
    ]);
    expect(mocks.appointment.mock.calls[0][0].select).not.toHaveProperty("reason");
    expect(mail.text).toContain("Hello Dr Example");
    expect(mail.text).toContain("Date and time: 30 Dec 2026, 10:00 (WAT, UTC+01:00)");
    expect(mail.text).toContain("Consultation mode: video");
    expect(mail.text).toContain("Current status: booked");
    expect(mail.text).toContain("Booking reference: booking-1");
    expect(mail.text).toContain("5,000.00");
    expect(mail.text).not.toContain("private clinical detail");
    expect(mail.text).not.toContain("private note");
    expect(mail.html).toContain("Dr &lt;Example&gt;");
    expect(mail.html).not.toContain("Dr <Example>");
  });

  it("does not expose appointment details when the recipient is not authorised", async () => {
    mocks.appointment.mockResolvedValue(null);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const notification = renderNotification({ kind: "APPOINTMENT_REQUESTED", appointmentId: "booking-1" }, "DOCTOR");
    expect(await notificationEmailDetails("other-user", notification)).toEqual([]);
    expect(warning).toHaveBeenCalledWith("Notification email details unavailable", { kind: "appointment" });
    warning.mockRestore();
  });

  it("adds the preferred time, facility and amount to facility booking mail", async () => {
    mocks.booking.mockResolvedValue({
      id: "booking-2", preferredAt: new Date("2026-12-30T09:00:00Z"), status: "REQUESTED",
      amount: "2500", currency: "NGN", service: { facility: { laboratoryName: "Example Facility" } },
    });
    const notification = renderNotification({ kind: "FACILITY_BOOKING_REQUESTED", bookingId: "booking-2" }, "LAB_SCIENTIST");
    const details = await notificationEmailDetails("facility-owner", notification);
    expect(details).toEqual(expect.arrayContaining([
      { label: "Facility", value: "Example Facility" },
      { label: "Preferred date and time", value: "30 Dec 2026, 10:00 (WAT, UTC+01:00)" },
      { label: "Current status", value: "requested" },
      { label: "Booking reference", value: "booking-2" },
    ]));
    expect(mocks.booking.mock.calls[0][0].where.OR).toEqual([
      { patient: { userId: "facility-owner" } }, { service: { facility: { userId: "facility-owner" } } },
    ]);
  });

  it("includes the actual payment amount and receipt only for a payment participant", async () => {
    mocks.payment.mockResolvedValue({
      amount: "1234.50", currency: "NGN", status: "SUCCESSFUL",
      receiptNumber: "RCT-123", providerReference: "provider-ref",
    });
    const notification = renderNotification({ kind: "PAYMENT_SUCCESSFUL", paymentId: "payment-1" }, "PATIENT");
    const details = await notificationEmailDetails("payer-1", notification);
    expect(mocks.payment.mock.calls[0][0].where.OR).toEqual([{ payerId: "payer-1" }, { payeeId: "payer-1" }]);
    expect(details).toEqual(expect.arrayContaining([
      { label: "Current status", value: "successful" }, { label: "Reference", value: "RCT-123" },
    ]));
    expect(details.find((detail) => detail.label === "Amount")?.value).toContain("1,234.50");
  });

  it("includes credential expiry details only for the staff member or facility owner", async () => {
    mocks.credential.mockResolvedValue({
      type: "PROFESSIONAL_LICENSE", expiryDate: new Date("2026-12-30T00:00:00Z"),
      renewalStatus: "RENEWAL_DUE", staff: { facility: { laboratoryName: "Example Facility" } },
    });
    const notification = renderNotification({ kind: "CREDENTIAL_EXPIRING", credentialId: "credential-1" }, "LAB_SCIENTIST");
    const details = await notificationEmailDetails("staff-user", notification);
    expect(mocks.credential.mock.calls[0][0].where.OR).toEqual([
      { staff: { userId: "staff-user" } }, { staff: { facility: { userId: "staff-user" } } },
    ]);
    expect(details).toEqual(expect.arrayContaining([
      { label: "Facility", value: "Example Facility" },
      { label: "Expiry date", value: "30 Dec 2026" },
      { label: "Current status", value: "renewal due" },
    ]));
    expect(mocks.credential.mock.calls[0][0].select).not.toHaveProperty("number");
  });
});
