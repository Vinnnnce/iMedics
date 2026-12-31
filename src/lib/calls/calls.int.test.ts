/** Guest consent flow and reminder idempotency against PostgreSQL. Twilio is faked. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const sent: { to: string; body: string }[] = [];
vi.mock("@/lib/messaging/twilio", () => ({
  availableChannels: () => ["SMS"],
  getMessagingProvider: () => ({
    send: async (message: { to: string; body: string }) => void sent.push(message),
    startVerification: async () => {},
    checkVerification: async (_phone: string, code: string) => code === "123456",
  }),
}));
vi.mock("./twilio", () => ({ getCallProvider: () => ({ ensureRoom: async () => "RM1", setRecording: async () => {}, issueToken: () => "jwt" }) }));

describe.skipIf(!url)("call guests and phone reminders", () => {
  let appointmentId: string;
  let sessionId: string;
  let userId: string;
  const scheduledAt = new Date();

  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://example.test");
    const { prisma } = await import("@/lib/prisma");
    const tag = randomUUID().slice(0, 8);
    const user = (name: string, role: "DOCTOR" | "PATIENT") =>
      prisma.user.create({ data: { clerkId: `${name}-${tag}`, email: `${name}-${tag}@example.test`, name, role } });
    const doctorUser = await user("doc", "DOCTOR");
    const patientUser = await user("pat", "PATIENT");
    userId = patientUser.id;
    const doctor = await prisma.doctorProfile.create({ data: { userId: doctorUser.id, specialty: "General", licenseNumber: `L-${tag}` } });
    const patient = await prisma.patient.create({ data: { userId, firstName: "Test", lastName: "Patient", caseNumber: `C-${tag}`, gender: "FEMALE", dateOfBirth: new Date("1990-01-01") } });
    ({ id: appointmentId } = await prisma.appointment.create({ data: { patientId: patient.id, doctorId: doctor.id, scheduledAt, status: "CONFIRMED" } }));
    ({ id: sessionId } = await prisma.callSession.create({ data: { appointmentId, roomName: `appt-${appointmentId}` } }));
  });

  it("gives a call only to its own patient and doctor", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { requireCallAppointment } = await import("./access");
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await expect(requireCallAppointment(owner, appointmentId)).resolves.toMatchObject({ id: appointmentId });
    const stranger = await prisma.user.create({ data: { clerkId: `x-${randomUUID()}`, email: `${randomUUID()}@example.test`, name: "Other", role: "PATIENT" } });
    await expect(requireCallAppointment(stranger, appointmentId)).rejects.toThrow(/not found/i);
  });

  it("lists a call as open only inside its window and scope", async () => {
    const { findOpenCalls } = await import("./open-calls");
    expect((await findOpenCalls({ id: appointmentId })).map((a) => a.id)).toEqual([appointmentId]);
    expect(await findOpenCalls({ id: appointmentId }, new Date(scheduledAt.getTime() - 60 * 60_000))).toEqual([]);
    expect(await findOpenCalls({ id: appointmentId, patientId: randomUUID() })).toEqual([]);
  });

  it("sends nothing until approval, then lets the link be used once", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { approveInvite, redeemInvite } = await import("./guests");
    const invite = await prisma.callInvite.create({ data: { sessionId, role: "CAREGIVER", name: "Guest", phone: "+2348030000000" } });
    expect(sent).toHaveLength(0);

    await approveInvite(invite.id);
    const token = sent[0].body.split("/join/")[1];
    await expect(redeemInvite(token, "000000", true)).rejects.toThrow(/code is wrong/);
    await expect(redeemInvite(token, "123456", true)).resolves.toMatchObject({ token: "jwt" });
    await expect(redeemInvite(token, "123456", true)).rejects.toThrow(/no longer valid/);
    await expect(approveInvite(invite.id)).rejects.toThrow(/no longer waiting/);
  });

  it("records only with the patient's consent and no unconsented guest", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { startRecording } = await import("./recording");
    const load = () => prisma.callSession.findUniqueOrThrow({ where: { id: sessionId } });
    await expect(startRecording(await load())).rejects.toThrow(/patient has not agreed/);

    await prisma.callSession.update({ where: { id: sessionId }, data: { recordingConsentAt: new Date() } });
    await prisma.callInvite.updateMany({ where: { sessionId }, data: { recordingConsentAt: null } });
    await expect(startRecording(await load())).rejects.toThrow(/guest has not agreed/);

    await prisma.callInvite.updateMany({ where: { sessionId }, data: { status: "REMOVED" } });
    await startRecording(await load());
    expect((await load()).recording).toBe(true);
  });

  it("sends each phone reminder once", async () => {
    const { prisma } = await import("@/lib/prisma");
    const { sendPhoneReminders } = await import("@/lib/messaging/appointment-reminders");
    await prisma.reminderSubscription.create({ data: { userId, channel: "SMS", phone: "+2348031111111", verifiedAt: new Date() } });
    const before = sent.length;
    await sendPhoneReminders({ id: appointmentId, scheduledAt }, [userId], "24h");
    await sendPhoneReminders({ id: appointmentId, scheduledAt }, [userId], "24h");
    expect(sent.length - before).toBe(1);
  });
});
