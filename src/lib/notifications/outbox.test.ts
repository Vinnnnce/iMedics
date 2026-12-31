import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  raw: vi.fn(), execute: vi.fn(), user: vi.fn(), create: vi.fn(), count: vi.fn(),
  preferences: vi.fn(), email: vi.fn(), push: vi.fn(), pushConfigured: vi.fn(),
  transaction: vi.fn(), notification: vi.fn(), details: vi.fn(), renderEmail: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {
  $queryRaw: mocks.raw, $executeRaw: mocks.execute, $transaction: mocks.transaction,
  user: { findFirst: mocks.user }, notification: { findFirst: mocks.notification }, pushSubscription: { count: mocks.count },
} }));
vi.mock("./preferences", () => ({
  getPreferenceMatrix: mocks.preferences,
  isChannelEnabled: (prefs: Record<string, boolean>, _type: string, channel: string) => prefs[channel],
}));
vi.mock("./email", () => ({ renderEmail: mocks.renderEmail, sendEmail: mocks.email, emailDeliveryErrorMetadata: () => ({ reason: "request_failed" }) }));
vi.mock("./email-details", () => ({ notificationEmailOptions: mocks.details }));
vi.mock("./push", () => ({ isPushConfigured: mocks.pushConfigured, sendPush: mocks.push }));
import { deliveryType, deliverPendingNotifications, hasNotificationOutbox, persistQueuedNotification } from "./outbox";

const job = { id: "job-1", owner_id: "user-1", title: "Account updated", href: "/profile",
  event_key: "notify:SYSTEM:notification-1", email_done: false, push_done: false };
afterEach(() => vi.unstubAllEnvs());
describe("existing-table notification outbox", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", "Medic1905 <sender@example.test>");
    mocks.raw.mockResolvedValue([job]);
    mocks.user.mockResolvedValue({ id: "user-1", clerkId: "clerk-1", status: "ACTIVE", email: "nobody@example.com", name: "Recipient" });
    mocks.notification.mockResolvedValue({ body: "A new appointment request.", data: { appointmentId: "appointment-1", toast: true } });
    mocks.details.mockResolvedValue({ recipientName: "Recipient", details: [] });
    mocks.renderEmail.mockReturnValue({ subject: "Update", html: "Update", text: "Update" });
    mocks.preferences.mockResolvedValue({ EMAIL: true, PUSH: true });
    mocks.count.mockResolvedValue(1);
    mocks.pushConfigured.mockReturnValue(true);
    mocks.email.mockResolvedValue(undefined);
    mocks.push.mockResolvedValue(true);
    mocks.transaction.mockImplementation(async callback => callback({ notification: { create: mocks.create }, $executeRaw: mocks.execute }));
  });
  it.each([
    ["critical:result:user", "LAB_RESULT"], ["followup:task", "APPOINTMENT"],
    ["notify:MESSAGE:id", "MESSAGE"], ["notify:PAYMENT:id", "PAYMENT"],
    ["notify:SYSTEM:id", "SYSTEM"], ["notify:LAB_RESULT:id", "LAB_RESULT"],
  ])("preserves preference category for %s", (key, type) => expect(deliveryType(key)).toBe(type));
  it("detects an absent existing migration without creating tables", async () => {
    mocks.raw.mockResolvedValue([{ installed: null }]);
    expect(await hasNotificationOutbox()).toBe(false);
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("writes the in-app notification and delivery record in one transaction", async () => {
    await persistQueuedNotification("user-1", { type: "SYSTEM", title: "Account updated", body: "Update", href: "/profile", data: {} }, true, "billing");
    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.create.mock.calls[0][0].data.data.toast).toBe(true);
    expect(mocks.execute.mock.calls[0][0].join("?")).toContain("INSERT INTO workspace_delivery");
    expect(mocks.execute.mock.calls[0].some((value: unknown) => typeof value === "string" && value.startsWith("notify:SYSTEM:") && value.endsWith(":billing"))).toBe(true);
  });
  it("does not insert a job after notification persistence fails", async () => {
    mocks.create.mockRejectedValue(new Error("database unavailable"));
    await expect(persistQueuedNotification("user-1", { type: "SYSTEM", title: "Update", body: "Update", href: "/", data: {} }, true)).rejects.toThrow();
    expect(mocks.execute).not.toHaveBeenCalled();
  });
  it("leases jobs before sending and supplies email idempotency", async () => {
    expect(await deliverPendingNotifications()).toEqual({ attempted: 1, completed: 1 });
    const sql = mocks.raw.mock.calls[0][0].join("?");
    expect(sql).toContain("FOR UPDATE SKIP LOCKED");
    expect(sql).toContain("attempts < 5");
    expect(mocks.email.mock.calls[0][0].idempotencyKey).toBe(job.id);
    expect(mocks.push.mock.calls[0][1].type).toBe("SYSTEM");
  });
  it("uses the saved sender category when delivering a queued notification", async () => {
    mocks.raw.mockResolvedValue([{ ...job, event_key: "notify:SYSTEM:notification-1:billing" }]);
    await deliverPendingNotifications();
    expect(mocks.email.mock.calls[0][0].sender).toBe("billing");
  });
  it("restores the saved event body and data for email without changing push content", async () => {
    mocks.details.mockResolvedValue({ recipientName: "Recipient", details: [{ label: "Date and time", value: "30 Dec 2026, 10:00 (WAT)" }] });
    await deliverPendingNotifications();
    expect(mocks.notification).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "notification-1", userId: "user-1" },
    }));
    expect(mocks.details).toHaveBeenCalledWith(expect.objectContaining({ id: "user-1", email: "nobody@example.com" }), expect.objectContaining({
      body: "A new appointment request.", data: { appointmentId: "appointment-1" },
    }), undefined);
    expect(mocks.renderEmail).toHaveBeenCalledWith(expect.objectContaining({ body: "A new appointment request." }), {
      recipientName: "Recipient", details: [{ label: "Date and time", value: "30 Dec 2026, 10:00 (WAT)" }],
    });
    expect(mocks.push.mock.calls[0][1].body).toContain("update in your secure account");
  });
  it("checks current channel consent at delivery time", async () => {
    mocks.preferences.mockResolvedValue({ EMAIL: false, PUSH: false });
    expect((await deliverPendingNotifications()).completed).toBe(1);
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("does not redeliver completed channels", async () => {
    mocks.raw.mockResolvedValue([{ ...job, email_done: true }]);
    await deliverPendingNotifications();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledOnce();
  });
  it("retries provider failure without counting it as complete", async () => {
    mocks.email.mockRejectedValue(new Error("provider unavailable"));
    expect((await deliverPendingNotifications()).completed).toBe(0);
    expect(mocks.execute.mock.calls[0]).toContain(false);
  });
  it("keeps unconfigured channels pending without exhausting their retry budget", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    mocks.pushConfigured.mockReturnValue(false);
    expect((await deliverPendingNotifications()).completed).toBe(0);
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.execute.mock.calls[0]).toContain(1);
  });
  it("keeps email pending without consuming retries when the sender is missing", async () => {
    vi.stubEnv("EMAIL_FROM", "");
    mocks.pushConfigured.mockReturnValue(false);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await deliverPendingNotifications();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.execute.mock.calls[0]).toContain(1);
    expect(warning).toHaveBeenCalledWith("Notification email delivery blocked", { reason: "missing_sender" });
    warning.mockRestore();
  });
  it("does not send to blocked or removed recipients", async () => {
    mocks.user.mockResolvedValue(null);
    await deliverPendingNotifications();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("closes the push channel when no browser is enrolled, so jobs do not pile up", async () => {
    mocks.count.mockResolvedValue(0);
    expect((await deliverPendingNotifications()).completed).toBe(1);
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
