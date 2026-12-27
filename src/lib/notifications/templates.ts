import { renderEmailTemplate, type EmailSender } from "./email";

export type RecommendedEmailTemplate =
  | "EMAIL_VERIFICATION"
  | "WELCOME"
  | "PASSWORD_RESET"
  | "PASSWORD_CHANGED"
  | "NEW_DEVICE_LOGIN"
  | "MFA_CODE"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_RESTORED"
  | "APPOINTMENT_REQUESTED"
  | "APPOINTMENT_CONFIRMED"
  | "APPOINTMENT_DECLINED"
  | "APPOINTMENT_CANCELLED"
  | "APPOINTMENT_RESCHEDULED"
  | "APPOINTMENT_REMINDER"
  | "APPOINTMENT_COMPLETED"
  | "APPOINTMENT_NO_SHOW"
  | "PAYMENT_SUCCESSFUL"
  | "PAYMENT_FAILED"
  | "PAYMENT_PENDING"
  | "REFUND_REQUESTED"
  | "REFUND_APPROVED"
  | "REFUND_DECLINED"
  | "REFUND_COMPLETED"
  | "SUBSCRIPTION_ACTIVATED"
  | "SUBSCRIPTION_RENEWED"
  | "SUBSCRIPTION_RENEWAL_DUE"
  | "SUBSCRIPTION_CANCELLED"
  | "SUBSCRIPTION_EXPIRED"
  | "PLAN_CHANGED"
  | "PAYMENT_METHOD_EXPIRING"
  | "INVOICE_AVAILABLE"
  | "NEW_MESSAGE"
  | "MESSAGE_DIGEST"
  | "NEW_RESULT"
  | "DOCUMENT_AVAILABLE"
  | "DOCUMENT_ACTION_NEEDED"
  | "MEDICATION_REMINDER"
  | "PRESCRIPTION_UPDATED"
  | "CARE_TASK_CREATED"
  | "CARE_TASK_COMPLETED"
  | "PREVENTIVE_CARE_DUE"
  | "WELFARE_ALERT"
  | "CRITICAL_RESULT"
  | "REFERRAL_RECEIVED"
  | "CONSENT_CHANGED"
  | "STAFF_INVITATION"
  | "STAFF_INVITATION_REMINDER"
  | "STAFF_JOINED"
  | "ACCESS_GRANTED"
  | "ACCESS_CHANGED"
  | "ACCESS_SUSPENDED"
  | "ACCESS_TERMINATED"
  | "CREDENTIAL_EXPIRING"
  | "CREDENTIAL_EXPIRED"
  | "CREDENTIAL_VERIFIED"
  | "CREDENTIAL_REJECTED"
  | "FACILITY_BOOKING"
  | "FACILITY_BOOKING_UPDATED"
  | "PARTNER_INVITATION"
  | "SUPPORT_ACKNOWLEDGED"
  | "SUPPORT_RESPONSE"
  | "SUPPORT_STATUS_UPDATED"
  | "SUPPORT_RESOLVED"
  | "SECURITY_NOTICE"
  | "DATA_CORRECTION_CONFIRMED"
  | "SERVICE_OUTAGE"
  | "PRODUCT_UPDATE"
  | "EDUCATIONAL_CONTENT"
  | "SURVEY_REQUEST"
  | "REENGAGEMENT"
  | "UNSUBSCRIBE_CONFIRMED";

export interface RecommendedEmailContext {
  name?: string;
  reference?: string;
  status?: string;
  href?: string;
  expiresAt?: string;
  amount?: string;
  currency?: string;
  planName?: string;
  facilityName?: string;
  subject?: string;
  message?: string;
  reason?: string;
  count?: number;
  date?: string;
}

export const RECOMMENDED_EMAIL_TEMPLATES: readonly RecommendedEmailTemplate[] =
  [
    "EMAIL_VERIFICATION",
    "WELCOME",
    "PASSWORD_RESET",
    "PASSWORD_CHANGED",
    "NEW_DEVICE_LOGIN",
    "MFA_CODE",
    "ACCOUNT_SUSPENDED",
    "ACCOUNT_RESTORED",
    "APPOINTMENT_REQUESTED",
    "APPOINTMENT_CONFIRMED",
    "APPOINTMENT_DECLINED",
    "APPOINTMENT_CANCELLED",
    "APPOINTMENT_RESCHEDULED",
    "APPOINTMENT_REMINDER",
    "APPOINTMENT_COMPLETED",
    "APPOINTMENT_NO_SHOW",
    "PAYMENT_SUCCESSFUL",
    "PAYMENT_FAILED",
    "PAYMENT_PENDING",
    "REFUND_REQUESTED",
    "REFUND_APPROVED",
    "REFUND_DECLINED",
    "REFUND_COMPLETED",
    "SUBSCRIPTION_ACTIVATED",
    "SUBSCRIPTION_RENEWED",
    "SUBSCRIPTION_RENEWAL_DUE",
    "SUBSCRIPTION_CANCELLED",
    "SUBSCRIPTION_EXPIRED",
    "PLAN_CHANGED",
    "PAYMENT_METHOD_EXPIRING",
    "INVOICE_AVAILABLE",
    "NEW_MESSAGE",
    "MESSAGE_DIGEST",
    "NEW_RESULT",
    "DOCUMENT_AVAILABLE",
    "DOCUMENT_ACTION_NEEDED",
    "MEDICATION_REMINDER",
    "PRESCRIPTION_UPDATED",
    "CARE_TASK_CREATED",
    "CARE_TASK_COMPLETED",
    "PREVENTIVE_CARE_DUE",
    "WELFARE_ALERT",
    "CRITICAL_RESULT",
    "REFERRAL_RECEIVED",
    "CONSENT_CHANGED",
    "STAFF_INVITATION",
    "STAFF_INVITATION_REMINDER",
    "STAFF_JOINED",
    "ACCESS_GRANTED",
    "ACCESS_CHANGED",
    "ACCESS_SUSPENDED",
    "ACCESS_TERMINATED",
    "CREDENTIAL_EXPIRING",
    "CREDENTIAL_EXPIRED",
    "CREDENTIAL_VERIFIED",
    "CREDENTIAL_REJECTED",
    "FACILITY_BOOKING",
    "FACILITY_BOOKING_UPDATED",
    "PARTNER_INVITATION",
    "SUPPORT_ACKNOWLEDGED",
    "SUPPORT_RESPONSE",
    "SUPPORT_STATUS_UPDATED",
    "SUPPORT_RESOLVED",
    "SECURITY_NOTICE",
    "DATA_CORRECTION_CONFIRMED",
    "SERVICE_OUTAGE",
    "PRODUCT_UPDATE",
    "EDUCATIONAL_CONTENT",
    "SURVEY_REQUEST",
    "REENGAGEMENT",
    "UNSUBSCRIBE_CONFIRMED",
  ] as const;

const senderCategories: Partial<Record<RecommendedEmailTemplate, EmailSender>> = {
  EMAIL_VERIFICATION: "security", PASSWORD_RESET: "security", PASSWORD_CHANGED: "security",
  NEW_DEVICE_LOGIN: "security", MFA_CODE: "security", ACCOUNT_SUSPENDED: "security",
  ACCOUNT_RESTORED: "security", SECURITY_NOTICE: "security", CONSENT_CHANGED: "security",
  PAYMENT_SUCCESSFUL: "billing", PAYMENT_FAILED: "billing", PAYMENT_PENDING: "billing",
  REFUND_REQUESTED: "billing", REFUND_APPROVED: "billing", REFUND_DECLINED: "billing",
  REFUND_COMPLETED: "billing", SUBSCRIPTION_ACTIVATED: "billing", SUBSCRIPTION_RENEWED: "billing",
  SUBSCRIPTION_RENEWAL_DUE: "billing", SUBSCRIPTION_CANCELLED: "billing",
  SUBSCRIPTION_EXPIRED: "billing", PLAN_CHANGED: "billing", PAYMENT_METHOD_EXPIRING: "billing",
  INVOICE_AVAILABLE: "billing",
  STAFF_INVITATION: "facilities", STAFF_INVITATION_REMINDER: "facilities", STAFF_JOINED: "facilities",
  ACCESS_GRANTED: "facilities", ACCESS_CHANGED: "facilities", ACCESS_SUSPENDED: "facilities",
  ACCESS_TERMINATED: "facilities", CREDENTIAL_EXPIRING: "facilities", CREDENTIAL_EXPIRED: "facilities",
  CREDENTIAL_VERIFIED: "facilities", CREDENTIAL_REJECTED: "facilities", FACILITY_BOOKING: "facilities",
  FACILITY_BOOKING_UPDATED: "facilities", PARTNER_INVITATION: "facilities",
  SUPPORT_ACKNOWLEDGED: "support", SUPPORT_RESPONSE: "support", SUPPORT_STATUS_UPDATED: "support",
  SUPPORT_RESOLVED: "support", DATA_CORRECTION_CONFIRMED: "support",
};

const actionLabels: Record<EmailSender, string> = {
  notifications: "Open Medic1905",
  support: "View support",
  security: "Review your account",
  billing: "View billing details",
  facilities: "View facility update",
};

function genericTemplate(
  kind: RecommendedEmailTemplate,
  heading: string,
  paragraphs: string[],
  context: RecommendedEmailContext = {},
): { subject: string; text: string; html: string; sender: EmailSender } {
  const sender = senderCategories[kind] ?? "notifications";
  const label = kind === "EMAIL_VERIFICATION" ? "Verify email address"
    : kind === "PASSWORD_RESET" ? "Reset password"
    : kind === "STAFF_INVITATION" || kind === "STAFF_INVITATION_REMINDER" ? "Review invitation"
    : actionLabels[sender];
  return { ...renderEmailTemplate({
    subject: heading,
    heading,
    paragraphs: ["Hello,", ...paragraphs],
    action: context.href
      ? { label, href: context.href }
      : undefined,
    closing: ["Kind regards,", "The Medic1905 Team"],
    footer: context.reference ? `Reference: ${context.reference}` : undefined,
  }), sender };
}

/** Render every recommended template through one privacy-safe branded layout. */
export function renderRecommendedEmailTemplate(
  kind: RecommendedEmailTemplate,
  context: RecommendedEmailContext = {},
) {
  const href = context.href || "/dashboard";
  const name = context.name ? ` ${context.name}` : "";
  const value =
    context.amount && context.currency
      ? `${context.currency} ${context.amount}`
      : context.amount;
  const when = context.date ? ` Scheduled: ${context.date}.` : "";
  const base = { ...context, href };

  switch (kind) {
    case "EMAIL_VERIFICATION":
      return genericTemplate(
        kind,
        "Verify your email address",
        [
          `Please confirm your email address to complete your Medic1905 account setup.${context.expiresAt ? ` This link expires ${context.expiresAt}.` : ""}`,
          "If you did not create an account, you can disregard this message.",
        ],
        { ...base, href: context.href || "/auth/callback" },
      );
    case "WELCOME":
      return genericTemplate(
        kind,
        `Welcome to Medic1905${name}`,
        [
          "Thank you for joining Medic1905. Your account is ready to use.",
          "Sign in to explore your dashboard and manage your account securely.",
        ],
        base,
      );
    case "PASSWORD_RESET":
      return genericTemplate(
        kind,
        "Reset your Medic1905 password",
        [
          `We received a request to reset the password for your Medic1905 account. Use the link below to choose a new password.${context.expiresAt ? ` The link expires ${context.expiresAt}.` : ""}`,
          "If you did not request a reset, do not use the link. Contact support if you are concerned about your account.",
        ],
        { ...base, href: context.href || "/sign-in" },
      );
    case "PASSWORD_CHANGED":
      return genericTemplate(
        kind,
        "Your password was changed",
        [
          "The password for your Medic1905 account has been changed.",
          "If you did not make this change, contact our support team immediately.",
        ],
        { ...base, href: "/profile" },
      );
    case "NEW_DEVICE_LOGIN":
      return genericTemplate(
        kind,
        "New sign-in detected",
        [
          "A sign-in to your Medic1905 account was detected on a new device.",
          "If you do not recognise this activity, change your password and contact our support team.",
        ],
        { ...base, href: "/profile" },
      );
    case "MFA_CODE":
      return genericTemplate(
        kind,
        "Complete your sign-in verification",
        [
          `Please continue the verification process to sign in to your Medic1905 account.${context.expiresAt ? ` The verification expires ${context.expiresAt}.` : ""}`,
          "Keep your verification code private. Medic1905 will never ask you to share it by email.",
        ],
        base,
      );
    case "ACCOUNT_SUSPENDED":
      return genericTemplate(
        kind,
        "Your account has been suspended",
        [
          context.reason || "Access to your Medic1905 account has been suspended.",
          "Please contact our support team if you have questions about your account or the next steps.",
        ],
        base,
      );
    case "ACCOUNT_RESTORED":
      return genericTemplate(
        kind,
        "Your account access has been restored",
        [
          "Access to your Medic1905 account has been restored.",
          "You can sign in to review your account and continue using the platform.",
        ],
        base,
      );
    case "APPOINTMENT_REQUESTED":
      return genericTemplate(
        kind,
        "Appointment request submitted",
        [
          `Your appointment request has been submitted and is awaiting confirmation.${when}`,
          "Sign in to check its status and review the available details.",
        ],
        base,
      );
    case "APPOINTMENT_CONFIRMED":
      return genericTemplate(
        kind,
        "Appointment confirmed",
        [
          `Your appointment has been confirmed.${when}`,
          "Sign in to review the appointment details and any instructions.",
        ],
        base,
      );
    case "APPOINTMENT_DECLINED":
      return genericTemplate(
        kind,
        "Appointment request declined",
        [
          "Your appointment request was not accepted by the provider.",
          "Sign in to review the update and consider another available appointment.",
        ],
        base,
      );
    case "APPOINTMENT_CANCELLED":
      return genericTemplate(
        kind,
        "Appointment cancelled",
        [
          `Your appointment has been cancelled.${when}`,
          "Sign in to review the update and any available next steps.",
        ],
        base,
      );
    case "APPOINTMENT_RESCHEDULED":
      return genericTemplate(
        kind,
        "Appointment rescheduled",
        [
          `The time of your appointment has changed.${when}`,
          "Please sign in to review the updated appointment details.",
        ],
        base,
      );
    case "APPOINTMENT_REMINDER":
      return genericTemplate(
        kind,
        "Upcoming appointment reminder",
        [
          `This is a reminder about your upcoming appointment.${when}`,
          "Sign in to review the details and any instructions before your appointment.",
        ],
        base,
      );
    case "APPOINTMENT_COMPLETED":
      return genericTemplate(
        kind,
        "Appointment completed",
        [
          "Your appointment has been marked as completed.",
          "Sign in to review any follow-up information available in your account.",
        ],
        base,
      );
    case "APPOINTMENT_NO_SHOW":
      return genericTemplate(
        kind,
        "Appointment marked as missed",
        [
          "Your appointment has been marked as missed.",
          "Sign in to review the appointment or contact your provider if you believe this is incorrect.",
        ],
        base,
      );
    case "PAYMENT_SUCCESSFUL":
      return genericTemplate(
        kind,
        "Payment successful",
        [
          `Your payment${value ? ` of ${value}` : ""} was successfully confirmed.`,
          "Sign in to view your payment details and receipt.",
        ],
        { ...base, href: context.href || "/payments" },
      );
    case "PAYMENT_FAILED":
      return genericTemplate(
        kind,
        "Payment failed",
        [
          "We could not confirm your payment.",
          "Sign in to review its status and the available payment options.",
        ],
        { ...base, href: context.href || "/payments" },
      );
    case "PAYMENT_PENDING":
      return genericTemplate(
        kind,
        "Payment awaiting confirmation",
        [
          "Your payment is awaiting confirmation.",
          "Please check its status in your account before making another payment.",
        ],
        base,
      );
    case "REFUND_REQUESTED":
      return genericTemplate(
        kind,
        "Refund request received",
        [
          "We have received your refund request.",
          "Sign in to review its current status and any available updates.",
        ],
        base,
      );
    case "REFUND_APPROVED":
      return genericTemplate(
        kind,
        "Refund approved",
        [
          "Your refund request has been approved.",
          "Sign in to review its processing status and payment details.",
        ],
        base,
      );
    case "REFUND_DECLINED":
      return genericTemplate(
        kind,
        "Refund request declined",
        [
          context.reason || "Your refund request was not approved.",
          "Sign in to review the request or contact support if you have questions.",
        ],
        base,
      );
    case "REFUND_COMPLETED":
      return genericTemplate(
        kind,
        "Refund completed",
        [
          `Your refund${value ? ` of ${value}` : ""} has been completed.`,
          "The time it takes to appear in your account depends on your financial provider.",
        ],
        base,
      );
    case "SUBSCRIPTION_ACTIVATED":
      return genericTemplate(
        kind,
        "Subscription activated",
        [
          `Your ${context.planName || "Medic1905"} subscription is now active.`,
          "Sign in to review your plan and subscription details.",
        ],
        { ...base, href: "/doctor/subscription" },
      );
    case "SUBSCRIPTION_RENEWED":
      return genericTemplate(
        kind,
        "Subscription renewed",
        [
          `Your ${context.planName || "Medic1905"} subscription has been renewed.`,
          "Sign in to review your updated subscription details.",
        ],
        { ...base, href: "/doctor/subscription" },
      );
    case "SUBSCRIPTION_RENEWAL_DUE":
      return genericTemplate(
        kind,
        "Subscription renewal due",
        [
          `Your subscription renewal is due${context.date ? ` on ${context.date}` : " soon"}.`,
          "Sign in to review your plan and any action needed to continue your subscription.",
        ],
        { ...base, href: "/doctor/subscription" },
      );
    case "SUBSCRIPTION_CANCELLED":
      return genericTemplate(
        kind,
        "Subscription cancelled",
        [
          "Your subscription has been cancelled.",
          "Sign in to review your plan status and access details.",
        ],
        { ...base, href: "/doctor/subscription" },
      );
    case "SUBSCRIPTION_EXPIRED":
      return genericTemplate(
        kind,
        "Subscription expired",
        [
          "Your subscription has expired.",
          "Sign in to review your plan status and available subscription options.",
        ],
        { ...base, href: "/doctor/subscription" },
      );
    case "PLAN_CHANGED":
      return genericTemplate(
        kind,
        "Subscription plan changed",
        [
          `Your plan has changed${context.planName ? ` to ${context.planName}` : ""}.`,
          "Sign in to review your updated subscription details.",
        ],
        { ...base, href: "/doctor/subscription" },
      );
    case "PAYMENT_METHOD_EXPIRING":
      return genericTemplate(
        kind,
        "Payment method expires soon",
        [
          "A payment method associated with your account will expire soon.",
          "Sign in to review your payment options and update them if needed.",
        ],
        { ...base, href: "/payments" },
      );
    case "INVOICE_AVAILABLE":
      return genericTemplate(
        kind,
        "Invoice available",
        [
          "A new invoice is available in your Medic1905 account.",
          "Sign in to review the invoice and its payment details.",
        ],
        { ...base, href: "/payments" },
      );
    case "NEW_MESSAGE":
      return genericTemplate(
        kind,
        "New secure message",
        [
          "You have received a new message in your Medic1905 account.",
          "Sign in to read and respond to it securely.",
        ],
        { ...base, href: context.href || "/patient/consult" },
      );
    case "MESSAGE_DIGEST":
      return genericTemplate(
        kind,
        "Unread message summary",
        [
          `You have ${context.count ?? "new"} unread message${context.count === 1 ? "" : "s"} in your Medic1905 account.`,
          "Sign in to review your conversations securely.",
        ],
        { ...base, href: context.href || "/patient/consult" },
      );
    case "NEW_RESULT":
      return genericTemplate(
        kind,
        "New result available",
        [
          "A new result is available in your Medic1905 account.",
          "Sign in securely to review it and any accompanying information.",
        ],
        { ...base, href: "/patient/results" },
      );
    case "DOCUMENT_AVAILABLE":
      return genericTemplate(
        kind,
        "Document available",
        [
          "A document is available in your Medic1905 account.",
          "Sign in to review it securely.",
        ],
        base,
      );
    case "DOCUMENT_ACTION_NEEDED":
      return genericTemplate(
        kind,
        "Document action required",
        [
          "A document in your Medic1905 account requires your attention.",
          "Sign in to review the document and the requested action.",
        ],
        base,
      );
    case "MEDICATION_REMINDER":
      return genericTemplate(
        kind,
        "Medication reminder",
        [
          "You have a scheduled medication reminder.",
          "Sign in to review the reminder and record any action needed.",
        ],
        { ...base, href: "/patient/reminders" },
      );
    case "PRESCRIPTION_UPDATED":
      return genericTemplate(
        kind,
        "Prescription updated",
        [
          "An update to a prescription is available in your Medic1905 account.",
          "Sign in to review the details securely.",
        ],
        base,
      );
    case "CARE_TASK_CREATED":
      return genericTemplate(
        kind,
        "New care task",
        [
          "A new care task has been assigned to you.",
          "Sign in to review the task and any instructions.",
        ],
        { ...base, href: "/workspace" },
      );
    case "CARE_TASK_COMPLETED":
      return genericTemplate(
        kind,
        "Care task completed",
        [
          "A care task has been marked as completed.",
          "Sign in to review the task and any available follow-up information.",
        ],
        { ...base, href: "/workspace" },
      );
    case "PREVENTIVE_CARE_DUE":
      return genericTemplate(
        kind,
        "Preventive care reminder",
        [
          "A preventive-care reminder is available in your account.",
          "Sign in to review the details and any suggested next steps.",
        ],
        base,
      );
    case "WELFARE_ALERT":
      return genericTemplate(
        kind,
        "Welfare alert",
        [
          "A person you support has not checked in within the period they configured.",
          "Please follow your agreed welfare-check procedure and review the alert in Medic1905.",
        ],
        base,
      );
    case "CRITICAL_RESULT":
      return genericTemplate(
        kind,
        "Critical result alert",
        [
          "A critical result requires immediate professional review.",
          "Sign in to review the secure alert and follow your organisation's clinical procedure.",
        ],
        base,
      );
    case "REFERRAL_RECEIVED":
      return genericTemplate(
        kind,
        "Referral received",
        [
          "A referral is waiting for review in your Medic1905 account.",
          "Sign in to review the details and any required action.",
        ],
        base,
      );
    case "CONSENT_CHANGED":
      return genericTemplate(
        kind,
        "Consent or document access changed",
        [
          "There has been a change to consent or document-sharing access.",
          "Sign in to review the current access details.",
        ],
        base,
      );
    case "STAFF_INVITATION":
      return genericTemplate(
        kind,
        "Staff invitation",
        [
          `You have been invited to join ${context.facilityName || "a facility"} on Medic1905.${context.expiresAt ? ` The invitation expires ${context.expiresAt}.` : ""}`,
          "Review the invitation and follow the instructions to join the team.",
        ],
        base,
      );
    case "STAFF_INVITATION_REMINDER":
      return genericTemplate(
        kind,
        "Staff invitation reminder",
        [
          `Your invitation to join ${context.facilityName || "a facility"} on Medic1905 is still pending.${context.expiresAt ? ` It expires ${context.expiresAt}.` : ""}`,
          "Review the invitation when you are ready to respond.",
        ],
        base,
      );
    case "STAFF_JOINED":
      return genericTemplate(
        kind,
        "Facility team updated",
        [
          "A new staff member has joined your facility on Medic1905.",
          "Sign in to review your team and their access.",
        ],
        base,
      );
    case "ACCESS_GRANTED":
      return genericTemplate(
        kind,
        "Account access granted",
        [
          "Access to an account or facility on Medic1905 has been granted.",
          "Sign in to review the details of your access.",
        ],
        base,
      );
    case "ACCESS_CHANGED":
      return genericTemplate(
        kind,
        "Account access changed",
        [
          context.message || "Your account access or role has changed.",
          "Sign in to review your current access or contact your facility administrator if you have questions.",
        ],
        base,
      );
    case "ACCESS_SUSPENDED":
      return genericTemplate(
        kind,
        "Account access suspended",
        [
          "Your access to the facility or account has been suspended.",
          "Please contact your facility administrator or our support team if you have questions.",
        ],
        base,
      );
    case "ACCESS_TERMINATED":
      return genericTemplate(
        kind,
        "Account access ended",
        [
          "Your access to the facility or account has ended.",
          "Contact your facility administrator or our support team if you have questions.",
        ],
        base,
      );
    case "CREDENTIAL_EXPIRING":
      return genericTemplate(
        kind,
        "Credential expires soon",
        [
          `A credential ${context.date ? `expires on ${context.date}` : "will expire soon"}.`,
          "Sign in to review the credential and any renewal requirements.",
        ],
        base,
      );
    case "CREDENTIAL_EXPIRED":
      return genericTemplate(
        kind,
        "Credential expired",
        [
          "A credential associated with your account has expired.",
          "Sign in to review its status and any required next steps.",
        ],
        base,
      );
    case "CREDENTIAL_VERIFIED":
      return genericTemplate(
        kind,
        "Credential verified",
        [
          "The review of your credential is complete, and the credential has been verified.",
          "Sign in to review its status.",
        ],
        base,
      );
    case "CREDENTIAL_REJECTED":
      return genericTemplate(
        kind,
        "Credential could not be verified",
        [
          context.reason || "Your credential could not be verified.",
          "Sign in to review the decision and any available next steps.",
        ],
        base,
      );
    case "FACILITY_BOOKING":
      return genericTemplate(
        kind,
        "Facility booking received",
        [
          "A new facility booking or service request is awaiting review.",
          "Sign in to review the request and its current status.",
        ],
        base,
      );
    case "FACILITY_BOOKING_UPDATED":
      return genericTemplate(
        kind,
        "Facility booking updated",
        [
          "There has been an update to your facility booking or service request.",
          "Sign in to review the latest details.",
        ],
        base,
      );
    case "PARTNER_INVITATION":
      return genericTemplate(
        kind,
        "Facility partner invitation",
        [
          "A facility has invited you to review a partnership connection on Medic1905.",
          "Sign in to review the invitation and respond.",
        ],
        base,
      );
    case "SUPPORT_ACKNOWLEDGED":
      return genericTemplate(
        kind,
        "Support request received",
        [
          "Thank you for contacting Medic1905. We have received your support request.",
          context.reference
            ? "Please keep the reference below for future enquiries. Do not send health details or passwords by email."
            : "Please do not send health details or passwords by email.",
        ],
        base,
      );
    case "SUPPORT_RESPONSE":
      return genericTemplate(
        kind,
        "Support team response",
        [
          "Our support team has added a response to your request.",
          "Please review the update and contact us if you need further assistance.",
        ],
        base,
      );
    case "SUPPORT_STATUS_UPDATED":
      return genericTemplate(
        kind,
        "Support request status updated",
        [
          context.status ? `Your support request status is now ${context.status.replace(/_/g, " ").toLowerCase()}.` : "The status of your support request has been updated.",
          "Please review the update or contact our support team if you have questions.",
        ],
        base,
      );
    case "SUPPORT_RESOLVED":
      return genericTemplate(
        kind,
        "Support request resolved",
        [
          "Your support request has been marked as resolved.",
          "If you need further assistance or the issue returns, please contact our support team.",
        ],
        base,
      );
    case "SECURITY_NOTICE":
      return genericTemplate(
        kind,
        "Important security notice",
        [
          context.message ||
            "An important security update affects your Medic1905 account.",
          "Please review your account and contact support if you notice activity you do not recognise.",
        ],
        base,
      );
    case "DATA_CORRECTION_CONFIRMED":
      return genericTemplate(
        kind,
        "Data correction request update",
        [
          "There is an update to your data correction request.",
          "Please contact our support team if you have questions about its status.",
        ],
        base,
      );
    case "SERVICE_OUTAGE":
      return genericTemplate(
        kind,
        "Service outage update",
        [
          context.message ||
            "Medic1905 is experiencing a service issue.",
          "Please check the support page for available updates.",
        ],
        { ...base, href: "/support" },
      );
    case "PRODUCT_UPDATE":
      return genericTemplate(
        kind,
        "Medic1905 product update",
        [
          context.message ||
            "A new Medic1905 feature or improvement is available.",
          "Sign in to learn more about the latest updates.",
        ],
        base,
      );
    case "EDUCATIONAL_CONTENT":
      return genericTemplate(
        kind,
        "Health education update",
        [
          "A new educational resource is available on Medic1905.",
          "This resource provides general information and does not replace advice from a qualified healthcare professional.",
        ],
        base,
      );
    case "SURVEY_REQUEST":
      return genericTemplate(
        kind,
        "Share your feedback",
        [
          "We would value your feedback on your experience with Medic1905.",
          "Your feedback helps us understand what is working and where we can improve.",
        ],
        base,
      );
    case "REENGAGEMENT":
      return genericTemplate(
        kind,
        "We would like to see you again",
        [
          "Your Medic1905 account is available whenever you need it.",
          "Sign in to check for any updates or tasks in your account.",
        ],
        base,
      );
    case "UNSUBSCRIBE_CONFIRMED":
      return genericTemplate(
        kind,
        "Email preferences updated",
        [
          "Your request to unsubscribe from the selected email category has been confirmed.",
          "You may still receive essential account and security messages. You can review your preferences in your account.",
        ],
        { ...base, href: "/profile#notifications" },
      );
  }
}

export function recommendedEmailTemplateNames() {
  return [...RECOMMENDED_EMAIL_TEMPLATES];
}
