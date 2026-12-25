import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  patientFind: vi.fn(),
  userFind: vi.fn(),
  contactCreate: vi.fn(),
  contactDelete: vi.fn(),
  ruleFind: vi.fn(),
  ruleUpdate: vi.fn(),
  ruleUpsert: vi.fn(),
  findContacts: vi.fn(),
  transaction: vi.fn(),
  audit: vi.fn(),
  acknowledge: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  withAuth: (_roles: unknown, handler: (request: Request, context: unknown) => Promise<Response>) => handler,
  parseBody: async (request: Request, schema: { parse(value: unknown): unknown }) => schema.parse(await request.json()),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    patient: { findUniqueOrThrow: mocks.patientFind },
    user: { findUnique: mocks.userFind },
    trustedContact: { create: mocks.contactCreate, findMany: mocks.findContacts },
    inactivityRule: { findUnique: mocks.ruleFind, update: mocks.ruleUpdate, upsert: mocks.ruleUpsert },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/audit", () => ({ writeAudit: mocks.audit }));
vi.mock("@/lib/welfare", () => ({ acknowledgeWelfareAlert: mocks.acknowledge }));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { POST, PUT } from "./route";

const user = { id: "patient-user", role: "PATIENT" };
const context = { user };
const contactIds = {
  first: "10000000-0000-4000-8000-000000000001",
  second: "10000000-0000-4000-8000-000000000002",
};
const tx = {
  trustedContact: { deleteMany: mocks.contactDelete },
  inactivityRule: { findUnique: mocks.ruleFind, update: mocks.ruleUpdate },
};

function request(method: string, body: unknown) {
  return new NextRequest("https://care.example/api/patient/welfare", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.patientFind.mockResolvedValue({ id: "patient-1" });
  mocks.transaction.mockImplementation(async (operation) => operation(tx));
});

describe("patient welfare controls", () => {
  it("does not allow patients to run the platform-wide inactivity sweep", async () => {
    await expect(POST(request("POST", { action: "runCheck" }), context)).rejects.toMatchObject({ name: "ZodError" });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("requires a contact id before attempting a removal", async () => {
    await expect(POST(request("POST", { action: "removeContact" }), context)).rejects.toMatchObject({ name: "ZodError" });
    expect(mocks.patientFind).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("removes one contact without discarding the other configured recipient", async () => {
    mocks.contactDelete.mockResolvedValue({ count: 1 });
    mocks.ruleFind.mockResolvedValue({ id: "rule-1", active: true, contactIds: [contactIds.first, contactIds.second] });
    mocks.ruleUpdate.mockResolvedValue({});

    const response = await POST(request("POST", { action: "removeContact", contactId: contactIds.first }), context);

    expect(response.status).toBe(200);
    expect(mocks.ruleUpdate).toHaveBeenCalledWith({
      where: { id: "rule-1" },
      data: { contactIds: [contactIds.second] },
    });
    expect(await response.json()).toEqual({ removed: 1, monitoringDeactivated: false });
  });

  it("deactivates monitoring when its last recipient is removed", async () => {
    mocks.contactDelete.mockResolvedValue({ count: 1 });
    mocks.ruleFind.mockResolvedValue({ id: "rule-1", active: true, contactIds: [contactIds.first] });
    mocks.ruleUpdate.mockResolvedValue({});

    const response = await POST(request("POST", { action: "removeContact", contactId: contactIds.first }), context);

    expect(mocks.ruleUpdate).toHaveBeenCalledWith({
      where: { id: "rule-1" },
      data: { contactIds: [], active: false },
    });
    expect(await response.json()).toEqual({ removed: 1, monitoringDeactivated: true });
  });

  it("adds a trusted contact using their account email, not an internal account id", async () => {
    mocks.userFind.mockResolvedValue({
      id: "trusted-user",
      email: "trusted@example.com",
      status: "ACTIVE",
      deletedAt: null,
    });
    mocks.contactCreate.mockResolvedValue({ id: "contact-1" });

    const response = await POST(request("POST", {
      action: "addContact",
      contact: { name: "Trusted person", relationship: "Relative", email: "TRUSTED@example.com" },
    }), context);

    expect(response.status).toBe(201);
    expect(mocks.userFind).toHaveBeenCalledWith(expect.objectContaining({ where: { email: "trusted@example.com" } }));
    expect(mocks.contactCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ patientId: "patient-1", userId: "trusted-user", email: "trusted@example.com" }),
    }));
  });

  it("allows patients to save inactive settings with no contacts", async () => {
    mocks.findContacts.mockResolvedValue([]);
    mocks.ruleUpsert.mockResolvedValue({ id: "rule-1", active: false, contactIds: [] });

    const response = await PUT(request("PUT", {
      thresholdHours: 48,
      escalationHours: null,
      gracePeriodMinutes: 0,
      active: false,
      contactIds: [],
      consent: false,
    }), context);

    expect(response.status).toBe(200);
    expect(mocks.ruleUpsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ active: false, contactIds: [] }),
    }));
    expect(prisma.patient.findUniqueOrThrow).toHaveBeenCalled();
  });

  it("allows an authenticated clinician contact to acknowledge an alert", async () => {
    mocks.acknowledge.mockResolvedValue({ id: "alert-1" });

    const response = await POST(
      request("POST", { action: "acknowledge", alertId: "10000000-0000-4000-8000-000000000003" }),
      { user: { id: "clinician-user", role: "DOCTOR" } },
    );

    expect(response.status).toBe(200);
    expect(mocks.acknowledge).toHaveBeenCalledWith("10000000-0000-4000-8000-000000000003", "clinician-user");
    expect(mocks.patientFind).not.toHaveBeenCalled();
  });
});
