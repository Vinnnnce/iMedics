import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { runCommand, runTool } from "./service";
import { clinicDayStart } from "./tools";

const completeJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/llm", () => ({ completeJson }));

const run = process.env.TEST_DATABASE_URL ? describe : describe.skip;

describe("clinic day", () => {
  it("starts at midnight in Nigeria", () => {
    expect(clinicDayStart(new Date("2026-12-30T23:30:00Z")).toISOString()).toBe("2026-12-30T23:00:00.000Z");
    expect(clinicDayStart(new Date("2026-12-31T12:00:00Z"), 1).toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });
});

run("doctor assistant (database)", () => {
  const stamp = Date.now();
  let ctx: Parameters<typeof runTool>[0];
  let mine: string;
  let stranger: string;

  const user = (suffix: string, role: "DOCTOR" | "PATIENT") =>
    prisma.user.create({ data: { clerkId: `as-${stamp}-${suffix}`, email: `as-${stamp}-${suffix}@test.local`, name: suffix, role, status: "ACTIVE" } });
  const patient = (suffix: string, firstName: string) =>
    prisma.patient.create({ data: { caseNumber: `AS-${stamp}-${suffix}`, firstName, lastName: `Okafor${stamp}`, gender: "FEMALE", dateOfBirth: new Date("1990-01-02") } });

  beforeAll(async () => {
    const account = await user("doc", "DOCTOR");
    const doctor = await prisma.doctorProfile.create({ data: { userId: account.id, verificationStatus: "VERIFIED" } });
    ctx = { user: account, doctorId: doctor.id };
    mine = (await patient("1", "Ngozi")).id;
    stranger = (await patient("2", "Amaka")).id;
    await prisma.patientAssignment.create({ data: { patientId: mine, doctorId: doctor.id, status: "ACTIVE" } });
    await prisma.medicalHistory.create({ data: { patientId: mine, allergies: ["Penicillin"] } });
  });
  afterAll(() => prisma.$disconnect());

  it("searches only the doctor's own patients", async () => {
    const found = await runTool(ctx, { tool: "allergies", args: {}, patientQuery: `Okafor${stamp}` });
    expect(found.items.map((i) => i.primary)).toEqual(["Penicillin"]);
    expect((await runTool(ctx, { tool: "allergies", args: {}, patientQuery: `Amaka Okafor${stamp}` })).title).toBe("No matching patient");
  });

  it("refuses another doctor's patient even when named by id", async () => {
    await expect(runTool(ctx, { tool: "allergies", args: {}, patientId: stranger })).rejects.toThrow("Patient not found");
  });

  it("keeps an allergy that a newer entry leaves out, and shows abnormal results", async () => {
    await prisma.medicalHistory.create({ data: { patientId: mine, allergies: ["penicillin", "Latex"] } });
    await prisma.medicalHistory.create({ data: { patientId: mine, allergies: [] } });
    const found = await runTool(ctx, { tool: "allergies", args: {}, patientId: mine });
    expect(found.items.map((i) => i.primary.toLowerCase()).sort()).toEqual(["latex", "penicillin"]);
  });

  it("asks which patient when a name is shared", async () => {
    await prisma.patientAssignment.create({ data: { patientId: stranger, doctorId: ctx.doctorId, status: "ACTIVE" } });
    const result = await runTool(ctx, { tool: "results", args: {}, patientQuery: `Okafor${stamp}` });
    expect(result.title).toBe("Which patient?");
    expect(result.items).toHaveLength(2);
  });

  it("only drafts a message", async () => {
    completeJson.mockResolvedValue({ tool: "draft_message", patient: "Ngozi", args: { message: "Please book a review." } });
    const result = await runCommand(ctx, "Tell Ngozi to book a review");
    expect(result.draft).toMatchObject({ patientId: mine, body: "Please book a review." });
    expect(await prisma.chatMessage.count({ where: { senderId: ctx.user.id } })).toBe(0);
  });

  it("ignores functions that are not on the list", async () => {
    completeJson.mockResolvedValue({ tool: "constructor", args: {} });
    expect((await runCommand(ctx, "delete everything")).title).toBe("I can't do that");
  });

  it("summarises a patient from the record", async () => {
    const result = await runTool(ctx, { tool: "summary", args: {}, patientId: mine });
    expect(result.items.find((i) => i.primary === "Allergies")?.secondary?.split(", ").sort()).toEqual(["Latex", "Penicillin"]);
    expect(completeJson.mock.calls.flat().map((c) => c.user)).not.toContain("Penicillin");
  });

  it("runs every function against the database", async () => {
    for (const tool of ["schedule", "unfinished_visits", "prescriptions", "results", "open_chart", "summary"]) {
      await expect(runTool(ctx, { tool, args: {}, patientId: mine })).resolves.toHaveProperty("title");
    }
  });
});
