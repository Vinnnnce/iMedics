import { afterEach, describe, expect, it, vi } from "vitest";
import { renderNotification, type NotificationEvent } from "./events";
import { renderEmail, renderEmailTemplate, sendEmail } from "./email";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("privacy-safe notification email templates", () => {
  const events: NotificationEvent[] = [
    { kind: "APPOINTMENT_CONFIRMED", appointmentId: "appointment-id" },
    { kind: "RESULTS_AVAILABLE", analysisId: "analysis-id" },
    { kind: "MESSAGE_RECEIVED", conversationId: "conversation-id" },
    { kind: "PAYMENT_SUCCESSFUL", paymentId: "payment-id" },
    { kind: "TASK_CREATED", taskId: "task-id" },
    { kind: "TASK_COMPLETED", taskId: "task-id" },
    { kind: "ACCOUNT_REGISTERED" }, { kind: "ACCOUNT_UPDATED" },
  ];
  it.each(events)("renders $kind as text and escaped HTML", event => {
    const template = renderEmail(renderNotification(event, "PATIENT"));
    expect(template.subject).toContain("Medic1905");
    expect(template.text).toContain("Sign in");
    expect(template.html).toContain("Open Medic1905");
    expect(template.text).not.toMatch(/task-id|conversation-id|analysis-id/);
  });
  it("escapes injected markup and prevents external notification links", () => {
    const template = renderEmail({ type: "SYSTEM", title: "<script>alert(1)</script>", body: "<img src=x>", href: "//evil.example", data: {} });
    expect(template.html).not.toContain("<script>");
    expect(template.html).not.toContain("<img src=x>");
    expect(template.html).not.toContain("//evil.example");
  });
  it("renders a branded responsive template with a text alternative", () => {
    const template = renderEmailTemplate({
      subject: "Support update",
      heading: "We received your message",
      paragraphs: ["Your reference is SUP-123.", "<script>alert(1)</script>"],
      action: { label: "Open support", href: "/support" },
    });
    expect(template.subject).toContain("Medic1905");
    expect(template.text).toContain("SUP-123");
    expect(template.html).toContain("width=\"100%\"");
    expect(template.html).toContain("Manage email preferences");
    expect(template.html).not.toContain("<script>");
  });
  it("rejects invalid recipients and incomplete content", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    await expect(sendEmail({ to: "not-an-email", subject: "Update", text: "Update", html: "<p>Update</p>" })).rejects.toThrow("recipient");
    await expect(sendEmail({ to: "nobody@example.com", subject: "Update", text: "", html: "" })).rejects.toThrow("incomplete");
  });
  it("does not claim unconfigured email was delivered", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await expect(sendEmail({ to: "nobody@example.com", subject: "Update", text: "Update", html: "Update" })).rejects.toMatchObject({ reason: "missing_api_key" });
  });
  it("requires a configured sender instead of using a placeholder", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", " ");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendEmail({ to: "nobody@example.com", subject: "Update", text: "Update", html: "Update" })).rejects.toMatchObject({ reason: "missing_sender" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects an invalid configured sender before contacting the provider", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", "not-an-address");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendEmail({ to: "nobody@example.com", subject: "Update", text: "Update", html: "Update" })).rejects.toMatchObject({ reason: "invalid_sender" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([
    ["notifications", "Medic1905 Notifications <notification@example.test>"],
    ["support", "Medic1905 Support <support@example.test>"],
    ["security", "Medic1905 Security <security@example.test>"],
    ["billing", "Medic1905 Billing <billing@example.test>"],
    ["facilities", "Medic1905 Facilities <facilities@example.test>"],
  ] as const)("sends %s mail from its purpose-specific address on the configured domain", async (sender, from) => {
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", "Medic1905 <sender@example.test>");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail({ to: "nobody@example.com", subject: "Update", text: "Update", html: "Update", sender });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).from).toBe(from);
  });
  it("uses the billing sender for payment notifications and the general sender for other updates", () => {
    expect(renderEmail(renderNotification({ kind: "PAYMENT_SUCCESSFUL", paymentId: "id" }, "PATIENT")).sender).toBe("billing");
    expect(renderEmail(renderNotification({ kind: "ACCOUNT_UPDATED" }, "PATIENT")).sender).toBe("notifications");
  });
  it("reports the provider status without exposing the response body", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", "Medic1905 <sender@example.test>");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("private provider details", { status: 403 })));
    await expect(sendEmail({ to: "nobody@example.com", subject: "Update", text: "Update", html: "Update" })).rejects.toMatchObject({
      reason: "provider_rejected", status: 403, message: expect.not.stringContaining("private provider details"),
    });
  });
  it("sends the stable idempotency key and a bounded request", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("EMAIL_FROM", "Medic1905 <sender@example.test>");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail({ to: "nobody@example.com", subject: "Update", text: "Update", html: "Update", idempotencyKey: "delivery-id" });
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers["Idempotency-Key"]).toBe("delivery-id");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});
