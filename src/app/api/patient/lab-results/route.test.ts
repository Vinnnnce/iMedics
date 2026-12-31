import { beforeEach, expect, it, vi } from "vitest";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => void fn(),
}));

const auth = vi.hoisted(() => ({ requireUser: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requireUser: auth.requireUser,
  requireRole: auth.requireUser,
  getCurrentUser: auth.requireUser,
}));

const db = vi.hoisted(() => ({
  categories: { findFirst: vi.fn() },
  patients: { findFirst: vi.fn() },
  results: { findFirst: vi.fn(), create: vi.fn() },
  assignments: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    investigation_categories: db.categories,
    patient: db.patients,
    labResult: db.results,
    patientAssignment: db.assignments,
  },
}));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn() }));
vi.mock("@/lib/notifications/service", () => ({ queueNotification: vi.fn() }));

import { NextRequest } from "next/server";
import { POST } from "./route";

const USER_ID = "11111111-2222-4333-8444-555555555555";

const invoke = (analysisCategoryKey = "haematology") =>
  POST(
    new NextRequest("https://care.example/api/patient/lab-results", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "https://care.example" },
      body: JSON.stringify({
        panelType: "Full blood count",
        analysisCategoryKey,
        testDate: "2026-12-01",
        values: [{ name: "Haemoglobin", value: "13.2" }],
        attested: true,
      }),
    }),
    { params: Promise.resolve({}) },
  );

beforeEach(() => {
  vi.clearAllMocks();
  auth.requireUser.mockResolvedValue({
    id: USER_ID,
    email: "patient@example.test",
    role: "PATIENT",
    status: "ACTIVE",
    onboardingComplete: true,
    deletedAt: null,
  });
  db.categories.findFirst.mockResolvedValue({ key: "haematology", name: "Haematology" });
  db.patients.findFirst.mockResolvedValue({ id: "patient-1" });
  db.results.findFirst.mockResolvedValue(null);
  db.results.create.mockResolvedValue({ id: "result-1" });
  db.assignments.findMany.mockResolvedValue([]);
});

it("stores the selected Laboratory Analysis category with the uploaded result", async () => {
  const response = await invoke();

  expect(response.status).toBe(201);
  expect(db.results.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        analysisCategoryKey: "haematology",
        analysisCategoryName: "Haematology",
      }),
    }),
  );
});

it("rejects categories outside the active Laboratory Analysis catalogue", async () => {
  db.categories.findFirst.mockResolvedValue(null);

  const response = await invoke("unknown-category");

  expect(response.status).toBe(400);
  expect(db.results.create).not.toHaveBeenCalled();
});
