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
});
