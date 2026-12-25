import { renderEmailTemplate } from "./email";

export type RecommendedEmailTemplate =
  | "EMAIL_VERIFICATION" | "WELCOME" | "PASSWORD_RESET" | "PASSWORD_CHANGED"
  | "NEW_DEVICE_LOGIN" | "MFA_CODE" | "ACCOUNT_SUSPENDED" | "ACCOUNT_RESTORED"
  | "APPOINTMENT_REQUESTED" | "APPOINTMENT_CONFIRMED" | "APPOINTMENT_DECLINED"
  | "APPOINTMENT_CANCELLED" | "APPOINTMENT_RESCHEDULED" | "APPOINTMENT_REMINDER"
  | "APPOINTMENT_COMPLETED" | "APPOINTMENT_NO_SHOW"
  | "PAYMENT_SUCCESSFUL" | "PAYMENT_FAILED" | "PAYMENT_PENDING"
  | "REFUND_REQUESTED" | "REFUND_APPROVED" | "REFUND_DECLINED" | "REFUND_COMPLETED"
  | "SUBSCRIPTION_ACTIVATED" | "SUBSCRIPTION_RENEWED" | "SUBSCRIPTION_RENEWAL_DUE"
  | "SUBSCRIPTION_CANCELLED" | "SUBSCRIPTION_EXPIRED" | "PLAN_CHANGED"
  | "PAYMENT_METHOD_EXPIRING" | "INVOICE_AVAILABLE"
  | "NEW_MESSAGE" | "MESSAGE_DIGEST" | "NEW_RESULT" | "DOCUMENT_AVAILABLE"
  | "DOCUMENT_ACTION_NEEDED" | "MEDICATION_REMINDER" | "PRESCRIPTION_UPDATED"
  | "CARE_TASK_CREATED" | "CARE_TASK_COMPLETED" | "PREVENTIVE_CARE_DUE"
  | "WELFARE_ALERT" | "CRITICAL_RESULT" | "REFERRAL_RECEIVED" | "CONSENT_CHANGED"
  | "STAFF_INVITATION" | "STAFF_INVITATION_REMINDER" | "STAFF_JOINED"
  | "ACCESS_GRANTED" | "ACCESS_CHANGED" | "ACCESS_SUSPENDED" | "ACCESS_TERMINATED"
  | "CREDENTIAL_EXPIRING" | "CREDENTIAL_EXPIRED" | "CREDENTIAL_VERIFIED" | "CREDENTIAL_REJECTED"
  | "FACILITY_BOOKING" | "FACILITY_BOOKING_UPDATED" | "PARTNER_INVITATION"
  | "SUPPORT_ACKNOWLEDGED" | "SUPPORT_RESPONSE" | "SUPPORT_STATUS_UPDATED"
  | "SUPPORT_RESOLVED" | "SECURITY_NOTICE" | "DATA_CORRECTION_CONFIRMED"
  | "SERVICE_OUTAGE" | "PRODUCT_UPDATE" | "EDUCATIONAL_CONTENT"
  | "SURVEY_REQUEST" | "REENGAGEMENT" | "UNSUBSCRIBE_CONFIRMED";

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

export const RECOMMENDED_EMAIL_TEMPLATES: readonly RecommendedEmailTemplate[] = [
  "EMAIL_VERIFICATION", "WELCOME", "PASSWORD_RESET", "PASSWORD_CHANGED",
  "NEW_DEVICE_LOGIN", "MFA_CODE", "ACCOUNT_SUSPENDED", "ACCOUNT_RESTORED",
  "APPOINTMENT_REQUESTED", "APPOINTMENT_CONFIRMED", "APPOINTMENT_DECLINED",
  "APPOINTMENT_CANCELLED", "APPOINTMENT_RESCHEDULED", "APPOINTMENT_REMINDER",
  "APPOINTMENT_COMPLETED", "APPOINTMENT_NO_SHOW",
  "PAYMENT_SUCCESSFUL", "PAYMENT_FAILED", "PAYMENT_PENDING",
  "REFUND_REQUESTED", "REFUND_APPROVED", "REFUND_DECLINED", "REFUND_COMPLETED",
  "SUBSCRIPTION_ACTIVATED", "SUBSCRIPTION_RENEWED", "SUBSCRIPTION_RENEWAL_DUE",
  "SUBSCRIPTION_CANCELLED", "SUBSCRIPTION_EXPIRED", "PLAN_CHANGED",
  "PAYMENT_METHOD_EXPIRING", "INVOICE_AVAILABLE",
  "NEW_MESSAGE", "MESSAGE_DIGEST", "NEW_RESULT", "DOCUMENT_AVAILABLE",
  "DOCUMENT_ACTION_NEEDED", "MEDICATION_REMINDER", "PRESCRIPTION_UPDATED",
  "CARE_TASK_CREATED", "CARE_TASK_COMPLETED", "PREVENTIVE_CARE_DUE",
  "WELFARE_ALERT", "CRITICAL_RESULT", "REFERRAL_RECEIVED", "CONSENT_CHANGED",
  "STAFF_INVITATION", "STAFF_INVITATION_REMINDER", "STAFF_JOINED",
  "ACCESS_GRANTED", "ACCESS_CHANGED", "ACCESS_SUSPENDED", "ACCESS_TERMINATED",
  "CREDENTIAL_EXPIRING", "CREDENTIAL_EXPIRED", "CREDENTIAL_VERIFIED", "CREDENTIAL_REJECTED",
  "FACILITY_BOOKING", "FACILITY_BOOKING_UPDATED", "PARTNER_INVITATION",
  "SUPPORT_ACKNOWLEDGED", "SUPPORT_RESPONSE", "SUPPORT_STATUS_UPDATED",
  "SUPPORT_RESOLVED", "SECURITY_NOTICE", "DATA_CORRECTION_CONFIRMED",
  "SERVICE_OUTAGE", "PRODUCT_UPDATE", "EDUCATIONAL_CONTENT",
  "SURVEY_REQUEST", "REENGAGEMENT", "UNSUBSCRIBE_CONFIRMED",
] as const;

function genericTemplate(
  kind: RecommendedEmailTemplate,
  heading: string,
  paragraphs: string[],
  context: RecommendedEmailContext = {},
): { subject: string; text: string; html: string } {
  return renderEmailTemplate({
    subject: heading,
    heading,
    paragraphs,
    action: context.href ? { label: "Open Medic1905", href: context.href } : undefined,
    footer: context.reference ? `Reference: ${context.reference}` : undefined,
  });
}

/** Render every recommended template through one privacy-safe branded layout. */
export function renderRecommendedEmailTemplate(
  kind: RecommendedEmailTemplate,
  context: RecommendedEmailContext = {},
) {
  const href = context.href || "/dashboard";
  const name = context.name ? ` ${context.name}` : "";
  const value = context.amount && context.currency ? `${context.currency} ${context.amount}` : context.amount;
  const when = context.date ? ` Scheduled: ${context.date}.` : "";
  const base = { ...context, href };

  switch (kind) {
    case "EMAIL_VERIFICATION":
      return genericTemplate(kind, "Verify your email address", [`Hi${name}, confirm your Medic1905 email address to complete account setup.${context.expiresAt ? ` This link expires ${context.expiresAt}.` : ""}`], { ...base, href: context.href || "/auth/callback" });
    case "WELCOME":
      return genericTemplate(kind, `Welcome to Medic1905${name}`, ["Your account is ready. Sign in to continue using the platform."], base);
    case "PASSWORD_RESET":
      return genericTemplate(kind, "Reset your Medic1905 password", [`Use this secure link to choose a new password.${context.expiresAt ? ` It expires ${context.expiresAt}.` : ""}`, "If you did not request this, ignore the email and secure your account."], { ...base, href: context.href || "/sign-in" });
    case "PASSWORD_CHANGED":
      return genericTemplate(kind, "Your password was changed", ["A password change was made to your Medic1905 account.", "If this was not you, contact support immediately."], { ...base, href: "/profile" });
    case "NEW_DEVICE_LOGIN":
      return genericTemplate(kind, "New sign-in detected", ["A sign-in to your Medic1905 account was detected.", "If this was not you, change your password and contact support."], { ...base, href: "/profile" });
    case "MFA_CODE":
      return genericTemplate(kind, "Your Medic1905 verification code", [`Use the verification code shown in this link when signing in.${context.expiresAt ? ` The code expires ${context.expiresAt}.` : ""}`, "Never share this code with anyone."], base);
    case "ACCOUNT_SUSPENDED":
      return genericTemplate(kind, "Your account has been suspended", [context.reason || "Access has been suspended pending review.", "Sign in or contact support for the next step."], base);
    case "ACCOUNT_RESTORED":
      return genericTemplate(kind, "Your account access has been restored", ["You can now sign in and use Medic1905 again."], base);
    case "APPOINTMENT_REQUESTED":
      return genericTemplate(kind, "Appointment request submitted", [`Your appointment request is waiting for confirmation.${when}`], base);
    case "APPOINTMENT_CONFIRMED":
      return genericTemplate(kind, "Appointment confirmed", [`Your appointment has been confirmed.${when}`], base);
    case "APPOINTMENT_DECLINED":
      return genericTemplate(kind, "Appointment request declined", ["The provider declined this appointment request. Open Medic1905 to review or choose another time."], base);
    case "APPOINTMENT_CANCELLED":
      return genericTemplate(kind, "Appointment cancelled", [`The appointment has been cancelled.${when}`], base);
    case "APPOINTMENT_RESCHEDULED":
      return genericTemplate(kind, "Appointment rescheduled", [`The appointment time has changed.${when}`], base);
    case "APPOINTMENT_REMINDER":
      return genericTemplate(kind, "Upcoming appointment reminder", [`This is a reminder for your upcoming appointment.${when}`], base);
    case "APPOINTMENT_COMPLETED":
      return genericTemplate(kind, "Appointment completed", ["Your appointment is complete. Sign in to review any available follow-up information."], base);
    case "APPOINTMENT_NO_SHOW":
      return genericTemplate(kind, "Appointment marked as missed", ["This appointment was marked as missed. Open Medic1905 to review available options."], base);
    case "PAYMENT_SUCCESSFUL":
      return genericTemplate(kind, "Payment successful", [`Your payment${value ? ` of ${value}` : ""} was successful.`, "You can view the receipt in Medic1905."], { ...base, href: context.href || "/payments" });
    case "PAYMENT_FAILED":
      return genericTemplate(kind, "Payment failed", ["The payment could not be completed. No further action is taken until you retry.", "You can try another available payment method in Medic1905."], { ...base, href: context.href || "/payments" });
    case "PAYMENT_PENDING":
      return genericTemplate(kind, "Payment awaiting confirmation", ["Your payment is pending confirmation. Do not make another payment unless instructed."], base);
    case "REFUND_REQUESTED":
      return genericTemplate(kind, "Refund request received", ["We received the refund request and it is awaiting review or processing."], base);
    case "REFUND_APPROVED":
      return genericTemplate(kind, "Refund approved", ["The refund has been approved and processing has started."], base);
    case "REFUND_DECLINED":
      return genericTemplate(kind, "Refund request declined", [context.reason || "The refund request was not approved."], base);
    case "REFUND_COMPLETED":
      return genericTemplate(kind, "Refund completed", [`The refund${value ? ` of ${value}` : ""} has been completed. Allow time for your financial provider to post it.`], base);
    case "SUBSCRIPTION_ACTIVATED":
      return genericTemplate(kind, "Subscription activated", [`Your ${context.planName || "Medic1905"} subscription is now active.`], { ...base, href: "/doctor/subscription" });
    case "SUBSCRIPTION_RENEWED":
      return genericTemplate(kind, "Subscription renewed", [`Your ${context.planName || "Medic1905"} subscription was renewed.`], { ...base, href: "/doctor/subscription" });
    case "SUBSCRIPTION_RENEWAL_DUE":
      return genericTemplate(kind, "Subscription renewal due", [`Your subscription renewal is due${context.date ? ` on ${context.date}` : " soon"}.`], { ...base, href: "/doctor/subscription" });
    case "SUBSCRIPTION_CANCELLED":
      return genericTemplate(kind, "Subscription cancelled", ["The subscription has been cancelled and will stop at the end of its paid period."], { ...base, href: "/doctor/subscription" });
    case "SUBSCRIPTION_EXPIRED":
      return genericTemplate(kind, "Subscription expired", ["Your subscription has expired. Existing records remain available according to your account rights."], { ...base, href: "/doctor/subscription" });
    case "PLAN_CHANGED":
      return genericTemplate(kind, "Subscription plan changed", [`Your plan has changed${context.planName ? ` to ${context.planName}` : ""}.`], { ...base, href: "/doctor/subscription" });
    case "PAYMENT_METHOD_EXPIRING":
      return genericTemplate(kind, "Payment method expires soon", ["One of your payment methods expires soon. Update it to avoid interrupted payments."], { ...base, href: "/payments" });
    case "INVOICE_AVAILABLE":
      return genericTemplate(kind, "Invoice available", ["A new invoice is available in your Medic1905 account."], { ...base, href: "/payments" });
    case "NEW_MESSAGE":
      return genericTemplate(kind, "New secure message", ["You received a new message. Sign in to read it."], { ...base, href: context.href || "/patient/consult" });
    case "MESSAGE_DIGEST":
      return genericTemplate(kind, "Unread message summary", [`You have ${context.count ?? "new"} unread message${context.count === 1 ? "" : "s"}. Sign in to read the conversations.`], { ...base, href: context.href || "/patient/consult" });
    case "NEW_RESULT":
      return genericTemplate(kind, "New result available", ["A result is available in your secure account."], { ...base, href: "/patient/results" });
    case "DOCUMENT_AVAILABLE":
      return genericTemplate(kind, "Document available", ["A document is available for secure review."], base);
    case "DOCUMENT_ACTION_NEEDED":
      return genericTemplate(kind, "Document action required", ["A document needs your review or signature."], base);
    case "MEDICATION_REMINDER":
      return genericTemplate(kind, "Medication reminder", ["It is time to review or confirm a scheduled medication reminder."], { ...base, href: "/patient/reminders" });
    case "PRESCRIPTION_UPDATED":
      return genericTemplate(kind, "Prescription updated", ["A prescription update is available in your secure account."], base);
    case "CARE_TASK_CREATED":
      return genericTemplate(kind, "New care task", ["A new care task has been assigned to you."], { ...base, href: "/workspace" });
    case "CARE_TASK_COMPLETED":
      return genericTemplate(kind, "Care task completed", ["A care task has been completed."], { ...base, href: "/workspace" });
    case "PREVENTIVE_CARE_DUE":
      return genericTemplate(kind, "Preventive care reminder", ["A preventive-care check is due. Sign in to review it."], base);
    case "WELFARE_ALERT":
      return genericTemplate(kind, "Welfare alert", ["A patient you look after has not checked in within the configured period. Follow your agreed welfare-check procedure."], base);
    case "CRITICAL_RESULT":
      return genericTemplate(kind, "Critical result alert", ["A critical result requires immediate professional review. Sign in to see the secure alert and follow clinical procedure."], base);
    case "REFERRAL_RECEIVED":
      return genericTemplate(kind, "Referral received", ["A referral is waiting for review."], base);
    case "CONSENT_CHANGED":
      return genericTemplate(kind, "Consent or document access changed", ["Document-sharing or consent access has changed. Sign in to review the current access."], base);
    case "STAFF_INVITATION":
      return genericTemplate(kind, "Staff invitation", [`You have been invited to join ${context.facilityName || "a facility"} on Medic1905.${context.expiresAt ? ` The invitation expires ${context.expiresAt}.` : ""}`], base);
    case "STAFF_INVITATION_REMINDER":
      return genericTemplate(kind, "Staff invitation reminder", [`Your invitation to ${context.facilityName || "a facility"} is still pending.${context.expiresAt ? ` It expires ${context.expiresAt}.` : ""}`], base);
    case "STAFF_JOINED":
      return genericTemplate(kind, "Facility team updated", ["A new staff member joined your facility."], base);
    case "ACCESS_GRANTED":
      return genericTemplate(kind, "Account access granted", ["Access to the account or facility has been granted."], base);
    case "ACCESS_CHANGED":
      return genericTemplate(kind, "Account access changed", [context.message || "Your account access or role has changed."], base);
    case "ACCESS_SUSPENDED":
      return genericTemplate(kind, "Account access suspended", ["Your access has been suspended. Contact your facility administrator or support."], base);
    case "ACCESS_TERMINATED":
      return genericTemplate(kind, "Account access ended", ["Your access to the facility or account has ended."], base);
    case "CREDENTIAL_EXPIRING":
      return genericTemplate(kind, "Credential expires soon", [`A credential expires soon${context.date ? ` on ${context.date}` : ""}. Renew it to avoid interruption.`], base);
    case "CREDENTIAL_EXPIRED":
      return genericTemplate(kind, "Credential expired", ["A credential has expired. Renewal or restoration may be required."], base);
    case "CREDENTIAL_VERIFIED":
      return genericTemplate(kind, "Credential verified", ["The credential review has been completed and the credential was verified."], base);
    case "CREDENTIAL_REJECTED":
      return genericTemplate(kind, "Credential could not be verified", [context.reason || "The credential review was not approved."], base);
    case "FACILITY_BOOKING":
      return genericTemplate(kind, "Facility booking received", ["A new facility booking or service request is waiting for review."], base);
    case "FACILITY_BOOKING_UPDATED":
      return genericTemplate(kind, "Facility booking updated", ["Your facility booking or service request has changed."], base);
    case "PARTNER_INVITATION":
      return genericTemplate(kind, "Facility partner invitation", ["A facility has invited you to review a partnership connection."], base);
    case "SUPPORT_ACKNOWLEDGED":
      return genericTemplate(kind, "Support request received", [`We received your support request.${context.reference ? ` Reference: ${context.reference}.` : ""}`, "Never send health details or passwords by email."], base);
    case "SUPPORT_RESPONSE":
      return genericTemplate(kind, "Support team response", ["The support team has added a response to your request."], base);
    case "SUPPORT_STATUS_UPDATED":
      return genericTemplate(kind, "Support request status updated", [`The status is now ${context.status || "updated"}.`], base);
    case "SUPPORT_RESOLVED":
      return genericTemplate(kind, "Support request resolved", ["Your support request has been resolved. Contact us again if the issue returns."], base);
    case "SECURITY_NOTICE":
      return genericTemplate(kind, "Important security notice", [context.message || "An important security update affects your Medic1905 account."], base);
    case "DATA_CORRECTION_CONFIRMED":
      return genericTemplate(kind, "Data correction completed", ["The requested data correction has been completed or scheduled."], base);
    case "SERVICE_OUTAGE":
      return genericTemplate(kind, "Service outage update", [context.message || "Medic1905 is experiencing a service issue. Updates are available on the support page."], { ...base, href: "/support" });
    case "PRODUCT_UPDATE":
      return genericTemplate(kind, "Medic1905 product update", [context.message || "A new Medic1905 feature or improvement is available."], base);
    case "EDUCATIONAL_CONTENT":
      return genericTemplate(kind, "Health education update", ["A new educational resource is available. This is general information and does not replace professional care."], base);
    case "SURVEY_REQUEST":
      return genericTemplate(kind, "Share your feedback", ["How was your Medic1905 experience? Your feedback helps improve the platform."], base);
    case "REENGAGEMENT":
      return genericTemplate(kind, "We would like to see you again", ["There may be updates or care tasks waiting in your Medic1905 account."], base);
    case "UNSUBSCRIBE_CONFIRMED":
      return genericTemplate(kind, "Email preferences updated", ["You have been unsubscribed from the requested email category. Essential account and security emails may still be sent."], { ...base, href: "/profile#notifications" });
  }
}

export function recommendedEmailTemplateNames() {
  return [...RECOMMENDED_EMAIL_TEMPLATES];
}

