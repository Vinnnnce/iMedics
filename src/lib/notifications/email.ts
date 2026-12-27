import type { RenderedNotification } from "./events";
import { safeNotificationHref } from "./safe-href";

export type EmailSender = "notifications" | "support" | "security" | "billing" | "facilities";

const senderIdentities: Record<EmailSender, { name: string; localPart: string }> = {
  notifications: { name: "Medic1905 Notifications", localPart: "notification" },
  support: { name: "Medic1905 Support", localPart: "support" },
  security: { name: "Medic1905 Security", localPart: "security" },
  billing: { name: "Medic1905 Billing", localPart: "billing" },
  facilities: { name: "Medic1905 Facilities", localPart: "facilities" },
};

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface EmailTemplateInput {
  subject: string;
  heading: string;
  paragraphs: string[];
  details?: { label: string; value: string }[];
  action?: { label: string; href: string };
  closing?: string[];
  footer?: string;
  preheader?: string;
}

export function absoluteEmailUrl(href: string): string {
  const value = href.trim();
  if (value.startsWith("//")) return `${appUrl()}/dashboard`;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : appUrl();
    } catch {
      return appUrl();
    }
  }
  return `${appUrl()}${value.startsWith("/") ? value : `/${value}`}`;
}

/** Shared branded layout for operational and transactional email templates. */
export function renderEmailTemplate(input: EmailTemplateInput) {
  const subject = input.subject.includes("Medic1905")
    ? input.subject
    : `${input.subject} · Medic1905`;
  const action = input.action ? {
    label: input.action.label,
    href: absoluteEmailUrl(input.action.href),
  } : undefined;
  const settings = `${appUrl()}/profile#notifications`;
  const support = `${appUrl()}/contact`;
  const text = [
    "Medic1905",
    "",
    input.heading,
    "",
    ...input.paragraphs.flatMap((paragraph) => [paragraph, ""]),
    ...(input.details?.flatMap((detail) => [`${detail.label}: ${detail.value}`]) ?? []),
    input.details?.length ? "" : null,
    action ? `${action.label}: ${action.href}` : null,
    ...(input.closing ? ["", ...input.closing] : []),
    input.footer ? "" : null,
    input.footer,
    "",
    "For your privacy, never send health details or passwords by email.",
    `Support: ${support}`,
    `Manage email preferences: ${settings}`,
  ].filter((line): line is string => line !== null).join("\n");
  const paragraphHtml = input.paragraphs
    .map((paragraph) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">${escapeHtml(paragraph)}</p>`)
    .join("");
  const detailHtml = input.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse">${input.details.map((detail) => `<tr><td style="padding:6px 12px 6px 0;font-size:14px;vertical-align:top;color:#4b5563">${escapeHtml(detail.label)}</td><td style="padding:6px 0;font-size:14px;vertical-align:top;color:#111827">${escapeHtml(detail.value)}</td></tr>`).join("")}</table>`
    : "";
  const preheader = escapeHtml(input.preheader || input.paragraphs[0] || input.heading);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;border:1px solid #e5e7eb">
<tr><td style="padding:32px 28px">
<p style="margin:0 0 24px;font-size:16px;font-weight:700;letter-spacing:.02em;color:#3730a3">Medic1905</p>
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;color:#111827">${escapeHtml(input.heading)}</h1>
${paragraphHtml}
${detailHtml}
${action ? `<p style="margin:24px 0"><a href="${escapeHtml(action.href)}" style="display:inline-block;background:#3730a3;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-size:14px;font-weight:600">${escapeHtml(action.label)}</a></p>` : ""}
${input.closing?.length ? `<p style="margin:20px 0 0;font-size:15px;line-height:1.6;color:#374151">${input.closing.map(escapeHtml).join("<br>")}</p>` : ""}
${input.footer ? `<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#4b5563">${escapeHtml(input.footer)}</p>` : ""}
<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0">
<p style="margin:0;font-size:12px;line-height:1.6;color:#4b5563">For your privacy, never send health details or passwords by email.<br><a href="${escapeHtml(support)}" style="color:#3730a3">Support</a> &nbsp; <a href="${escapeHtml(settings)}" style="color:#3730a3">Manage email preferences</a></p>
</td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject, text, html };
}

/** Render operational details separately from the generic in-app and push text. */
export function renderEmail(notification: RenderedNotification, options?: { recipientName?: string; details?: { label: string; value: string }[] }) {
  const link = `${appUrl()}${safeNotificationHref(notification.href)}`;
  return { ...renderEmailTemplate({
    subject: notification.title,
    heading: notification.title,
    paragraphs: [
      options?.recipientName ? `Hello ${options.recipientName},` : "Hello,",
      notification.body,
      "Sign in to your Medic1905 account to review the full details securely.",
    ],
    details: options?.details,
    action: { label: "Open Medic1905", href: link },
    closing: ["Kind regards,", "The Medic1905 Team"],
    preheader: notification.body,
  }), sender: notification.type === "PAYMENT" ? "billing" as const : "notifications" as const };
}

export class EmailDeliveryError extends Error {
  constructor(public readonly reason: "missing_api_key" | "missing_sender" | "invalid_sender" | "provider_rejected", public readonly status?: number) {
    super(`Email delivery failed: ${reason}${status ? ` (${status})` : ""}`);
  }
}

export function emailDeliveryErrorMetadata(error: unknown) {
  if (error instanceof EmailDeliveryError) {
    return { reason: error.reason, ...(error.status ? { status: error.status } : {}) };
  }
  return { reason: "request_failed" };
}

interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  sender?: EmailSender;
  idempotencyKey?: string;
}

/** Send through Resend's HTTP API. Provider responses may contain private data and are not logged. */
export async function sendEmail(input: SendEmailInput): Promise<void> {
  const recipient = input.to.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) throw new Error("Email recipient is invalid");
  if (!input.subject.trim() || input.subject.length > 160) throw new Error("Email subject is invalid");
  if (!input.text.trim() || !input.html.trim()) throw new Error("Email content is incomplete");
  if (input.text.length > 200_000 || input.html.length > 500_000) throw new Error("Email content is too large");
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) throw new EmailDeliveryError("missing_api_key");
  const configuredSender = process.env.EMAIL_FROM?.trim();
  if (!configuredSender) throw new EmailDeliveryError("missing_sender");
  const senderDomain = configuredSender.match(/(?:^|<)[^\s<>@]+@([^\s<>@]+)>?$/)?.[1];
  if (!senderDomain) throw new EmailDeliveryError("invalid_sender");
  const identity = senderIdentities[input.sender ?? "notifications"];
  const from = `${identity.name} <${identity.localPart}@${senderDomain}>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
  });
  if (!res.ok) throw new EmailDeliveryError("provider_rejected", res.status);
}

/** Operational emails must not fail the originating request. */
export async function sendBestEffortEmail(input: SendEmailInput): Promise<boolean> {
  try {
    await sendEmail(input);
    return true;
  } catch (error) {
    console.warn("Email delivery failed", emailDeliveryErrorMetadata(error));
    return false;
  }
}
