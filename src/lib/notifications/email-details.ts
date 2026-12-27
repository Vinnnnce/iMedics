import { clerkClient } from "@clerk/nextjs/server";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime, formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import type { EmailSender } from "./email";
import type { RenderedNotification } from "./events";

type Detail = { label: string; value: string };

const readable = (value: string) => value.replace(/_/g, " ").toLowerCase();
const money = (amount: { toString(): string }, currency: string) => `${formatMoney(amount.toString(), currency)} (${currency})`;
const dateTime = (date: Date) => `${formatClinicDateTime(date)} (WAT, UTC+01:00)`;

export async function notificationEmailOptions(
  recipient: { id: string; name: string; email: string; clerkId: string; status: string },
  notification: RenderedNotification,
  sender?: EmailSender,
): Promise<{ recipientName?: string; details?: Detail[] }> {
  if (process.env.EMAIL_INCLUDE_NOTIFICATION_DETAILS !== "true") return {};
  if (recipient.status !== "ACTIVE") {
    console.warn("Detailed notification email blocked", { reason: "inactive_recipient" });
    return {};
  }
  const clerk = await clerkClient();
  const identity = await clerk.users.getUser(recipient.clerkId);
  const primary = identity.primaryEmailAddress;
  if (primary?.verification?.status !== "verified" || primary.emailAddress.trim().toLowerCase() !== recipient.email.trim().toLowerCase()) {
    console.warn("Detailed notification email blocked", { reason: "unverified_recipient_email" });
    return {};
  }
  return { recipientName: recipient.name, details: await notificationEmailDetails(recipient.id, notification, sender) };
}

/** Fetch only authorised, non-clinical details at delivery time; never store them in the outbox. */
export async function notificationEmailDetails(
  userId: string,
  notification: RenderedNotification,
  sender?: EmailSender,
): Promise<Detail[]> {
  const { data, type } = notification;
  if (type === "APPOINTMENT" && data.appointmentId) {
    const appointment = await prisma.appointment.findFirst({
      where: {
        id: data.appointmentId,
        patient: { deletedAt: null },
        OR: [{ patient: { userId } }, { doctor: { userId } }],
      },
      select: {
        id: true, scheduledAt: true, durationMinutes: true, mode: true, status: true,
        feeAmount: true, feeCurrency: true,
        doctor: { select: { user: { select: { name: true } } } },
      },
    });
    if (!appointment) {
      console.warn("Notification email details unavailable", { kind: "appointment" });
      return [];
    }
    return [
      { label: "Doctor", value: appointment.doctor.user.name },
      { label: "Date and time", value: dateTime(appointment.scheduledAt) },
      { label: "Duration", value: `${appointment.durationMinutes} minutes` },
      { label: "Consultation mode", value: readable(appointment.mode) },
      { label: "Current status", value: readable(appointment.status) },
      { label: "Consultation fee", value: money(appointment.feeAmount, appointment.feeCurrency) },
      { label: "Booking reference", value: appointment.id },
    ];
  }
  if (type === "APPOINTMENT" && data.bookingId) {
    const booking = await prisma.facilityBooking.findFirst({
      where: {
        id: data.bookingId,
        patient: { deletedAt: null },
        OR: [{ patient: { userId } }, { service: { facility: { userId } } }],
      },
      select: {
        id: true, preferredAt: true, status: true, amount: true, currency: true,
        service: { select: { facility: { select: { laboratoryName: true } } } },
      },
    });
    if (!booking) {
      console.warn("Notification email details unavailable", { kind: "facility_booking" });
      return [];
    }
    return [
      ...(booking.service.facility.laboratoryName ? [{ label: "Facility", value: booking.service.facility.laboratoryName }] : []),
      { label: "Preferred date and time", value: dateTime(booking.preferredAt) },
      { label: "Current status", value: readable(booking.status) },
      { label: "Booking fee", value: money(booking.amount, booking.currency) },
      { label: "Booking reference", value: booking.id },
    ];
  }
  if (type === "PAYMENT" && data.paymentId) {
    const payment = await prisma.payment.findFirst({
      where: { id: data.paymentId, OR: [{ payerId: userId }, { payeeId: userId }] },
      select: { amount: true, currency: true, status: true, receiptNumber: true, providerReference: true },
    });
    if (!payment) {
      console.warn("Notification email details unavailable", { kind: "payment" });
      return [];
    }
    return [
      { label: "Amount", value: money(payment.amount, payment.currency) },
      { label: "Current status", value: readable(payment.status) },
      { label: "Reference", value: payment.receiptNumber || payment.providerReference },
    ];
  }
  if (type === "SYSTEM" && data.credentialId) {
    const credential = await prisma.staffCredential.findFirst({
      where: {
        id: data.credentialId,
        staff: { status: "ACTIVE" },
        OR: [{ staff: { userId } }, { staff: { facility: { userId } } }],
      },
      select: {
        type: true, expiryDate: true, renewalStatus: true,
        staff: { select: { facility: { select: { laboratoryName: true } } } },
      },
    });
    if (!credential) {
      console.warn("Notification email details unavailable", { kind: "credential" });
      return [];
    }
    return [
      ...(credential.staff.facility.laboratoryName ? [{ label: "Facility", value: credential.staff.facility.laboratoryName }] : []),
      { label: "Credential type", value: readable(credential.type) },
      ...(credential.expiryDate ? [{ label: "Expiry date", value: formatDate(credential.expiryDate) }] : []),
      { label: "Current status", value: readable(credential.renewalStatus) },
    ];
  }
  if (type === "SYSTEM" && data.subscriptionId) {
    const subscription = await prisma.doctorSubscription.findFirst({
      where: { id: data.subscriptionId, doctor: { userId } },
      select: {
        status: true, currentPeriodEnd: true, plan: { select: { name: true } },
        payment: { select: { amount: true, currency: true, receiptNumber: true, providerReference: true } },
      },
    });
    if (!subscription) {
      console.warn("Notification email details unavailable", { kind: "subscription" });
      return [];
    }
    return [
      { label: "Plan", value: subscription.plan.name },
      { label: "Current status", value: readable(subscription.status) },
      { label: "Current period ends", value: `${formatDate(subscription.currentPeriodEnd)} (WAT)` },
      ...(subscription.payment ? [
        { label: "Payment amount", value: money(subscription.payment.amount, subscription.payment.currency) },
        { label: "Payment reference", value: subscription.payment.receiptNumber || subscription.payment.providerReference },
      ] : []),
    ];
  }
  if (type === "SYSTEM" && data.facilityId) {
    const facility = await prisma.labStaffProfile.findFirst({
      where: { id: data.facilityId, userId },
      select: { laboratoryName: true },
    });
    if (!facility) {
      console.warn("Notification email details unavailable", { kind: "facility" });
      return [];
    }
    const details: Detail[] = facility.laboratoryName ? [{ label: "Facility", value: facility.laboratoryName }] : [];
    if (sender === "billing") {
      const subscription = await prisma.facilitySubscription.findUnique({
        where: { facilityId: data.facilityId },
        select: { status: true, trialEndsAt: true, currentPeriodEnd: true, plan: { select: { name: true } } },
      });
      if (subscription) {
        if (subscription.plan) details.push({ label: "Plan", value: subscription.plan.name });
        details.push({ label: "Current status", value: readable(subscription.status) });
        const periodEnd = subscription.currentPeriodEnd ?? (subscription.status === "TRIALING" ? subscription.trialEndsAt : null);
        if (periodEnd) details.push({ label: subscription.status === "TRIALING" ? "Trial ends" : "Current period ends", value: `${formatDate(periodEnd)} (WAT)` });
      }
    }
    return details;
  }
  return [];
}
