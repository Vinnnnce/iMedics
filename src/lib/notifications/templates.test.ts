import { describe, expect, it } from "vitest";
import {
  RECOMMENDED_EMAIL_TEMPLATES,
  renderRecommendedEmailTemplate,
  recommendedEmailTemplateNames,
} from "./templates";

describe("recommended email template catalog", () => {
  it("contains every recommended template and renders through the branded layout", () => {
    expect(recommendedEmailTemplateNames()).toEqual(RECOMMENDED_EMAIL_TEMPLATES);
    expect(RECOMMENDED_EMAIL_TEMPLATES.length).toBeGreaterThanOrEqual(70);

    for (const kind of RECOMMENDED_EMAIL_TEMPLATES) {
      const mail = renderRecommendedEmailTemplate(kind, {
        name: "Test User",
        reference: "REF-123",
        status: "IN_PROGRESS",
        href: "/dashboard",
        expiresAt: "tomorrow",
        amount: "100.00",
        currency: "NGN",
        planName: "Professional",
        facilityName: "Test Hospital",
        subject: "Test",
        message: "Test message",
        reason: "Test reason",
        count: 3,
        date: "2026-12-24",
      });
      expect(mail.subject).toContain("Medic1905");
      expect(mail.text).toContain("Medic1905");
      expect(mail.html).toContain("<!doctype html>");
      expect(mail.html).toContain("Manage email preferences");
    }
  });

  it("escapes contextual values in HTML and text", () => {
    const mail = renderRecommendedEmailTemplate("SUPPORT_RESPONSE", {
      name: "<script>alert(1)</script>",
      reference: "<img src=x>",
      href: "//evil.example",
    });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<img src=x>");
    expect(mail.html).not.toContain("//evil.example");
  });

  it.each(["NEW_MESSAGE", "MESSAGE_DIGEST"] as const)("links %s to the existing patient consultation inbox", (kind) => {
    const mail = renderRecommendedEmailTemplate(kind);
    expect(mail.html).toContain("/patient/consult");
    expect(mail.text).toContain("/patient/consult");
  });

  it.each([
    ["SUPPORT_RESPONSE", "support", "View support"],
    ["PASSWORD_RESET", "security", "Reset password"],
    ["PAYMENT_SUCCESSFUL", "billing", "View billing details"],
    ["STAFF_INVITATION", "facilities", "Review invitation"],
    ["WELCOME", "notifications", "Open Medic1905"],
  ] as const)("assigns %s its sender and action", (kind, sender, action) => {
    const mail = renderRecommendedEmailTemplate(kind);
    expect(mail.sender).toBe(sender);
    expect(mail.text).toContain(action);
  });

  it("writes a complete, personalised welcome in both formats", () => {
    const mail = renderRecommendedEmailTemplate("WELCOME", { name: "Ada" });
    expect(mail.text).toContain("Welcome to Medic1905 Ada");
    expect(mail.text).toContain("Thank you for joining Medic1905");
    expect(mail.text).toContain("Kind regards,\nThe Medic1905 Team");
    expect(mail.html).toContain("Kind regards,<br>The Medic1905 Team");
  });

  it("includes relevant invitation and support details without implying a missing reference", () => {
    const invitation = renderRecommendedEmailTemplate("STAFF_INVITATION", {
      facilityName: "Example Clinic",
      expiresAt: "tomorrow",
    });
    expect(invitation.text).toContain("Example Clinic");
    expect(invitation.text).toContain("expires tomorrow");
    const support = renderRecommendedEmailTemplate("SUPPORT_STATUS_UPDATED", { status: "IN_PROGRESS", reference: "SUP-123" });
    expect(support.text).toContain("status is now in progress");
    expect(support.text).toContain("Reference: SUP-123");
    expect(renderRecommendedEmailTemplate("SUPPORT_ACKNOWLEDGED").text).not.toContain("reference below");
  });
});
