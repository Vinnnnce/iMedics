/** Search scoping and arrival notices against PostgreSQL. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));

describe.skipIf(!url)("header search and arrival notices", () => {
  const surname = `Zed${randomUUID().slice(0, 6)}`;
  let patientUser: { id: string };
  let doctorUser: { id: string };
  let otherDoctorUser: { id: string };

  beforeAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    const user = async (role: "PATIENT" | "DOCTOR", name: string) => {
      const tag = randomUUID().slice(0, 8);
      return prisma.user.create({ data: { clerkId: `q-${tag}`, email: `q-${tag}@example.test`, name, role, status: "ACTIVE" } });
    };
    const doctor = async (name: string) => {
      const account = await user("DOCTOR", name);
      const profile = await prisma.doctorProfile.create({ data: { userId: account.id, specialty: "General", licenseNumber: randomUUID(), verificationStatus: "VERIFIED" } });
      return { account, profile };
    };
    const mine = await doctor(`Dr ${surname}`);
    const other = await doctor("Dr Other");
    patientUser = await user("PATIENT", "Patient");
    const patient = await prisma.patient.create({ data: { userId: patientUser.id, firstName: "Ada", lastName: surname, caseNumber: `Q-${surname}`, gender: "FEMALE", dateOfBirth: new Date("1990-01-01") } });
    await prisma.patientAssignment.create({ data: { patientId: patient.id, doctorId: mine.profile.id } });
    doctorUser = mine.account;
    otherDoctorUser = other.account;
  });

  it("finds a patient for their own doctor only, by full name", async () => {
    const { searchFor } = await import("./service");
    const own = await searchFor(doctorUser as never, `ada ${surname}`);
    expect(own.map((h) => h.kind)).toContain("patient");
    expect(await searchFor(otherDoctorUser as never, surname)).toEqual([]);
  });

  it("lets a patient find a verified doctor", async () => {
    const { searchFor } = await import("./service");
    const hits = await searchFor(patientUser as never, surname);
    expect(hits.filter((h) => h.kind === "doctor")).toHaveLength(1);
  });

  it("announces an arrival once, not on every rejoin", async () => {
    const { announceArrival } = await import("@/lib/calls/arrival");
    const { prisma } = await import("@/lib/prisma");
    const appointmentId = randomUUID();
    await announceArrival(doctorUser.id, appointmentId);
    await announceArrival(doctorUser.id, appointmentId);
    const sent = await prisma.notification.findMany({ where: { userId: doctorUser.id } });
    expect(sent.map((n) => n.title)).toEqual(["Your patient is waiting"]);
  });
});
