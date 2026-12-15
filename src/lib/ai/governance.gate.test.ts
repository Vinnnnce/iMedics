import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { platformSetting: { findUnique } } }));

import { AiDisabledError } from "./errors";
import { assertAiAllowed } from "./governance";

describe("assertAiAllowed (the gate in front of every AI call)", () => {
  beforeEach(() => {
    findUnique.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("blocks when no policy has ever been saved", async () => {
    findUnique.mockResolvedValue(null);
    await expect(assertAiAllowed({ feature: "PATIENT_ASSISTANT" })).rejects.toBeInstanceOf(AiDisabledError);
  });

  it("passes when a Super Admin has enabled AI", async () => {
    findUnique.mockResolvedValue({ value: { enabled: true } });
    await expect(assertAiAllowed({ feature: "PATIENT_ASSISTANT", facilityId: "f1" })).resolves.toBeUndefined();
  });

  it("fails closed when the policy cannot be read", async () => {
    findUnique.mockRejectedValue(new Error("db down"));
    await expect(assertAiAllowed({ feature: "PATIENT_ASSISTANT" })).rejects.toMatchObject({ name: "AiDisabledError", reason: "NOT_ENABLED" });
  });

  it("an organisation switched off is refused even though AI is enabled", async () => {
    findUnique.mockResolvedValue({ value: { enabled: true, disabledFacilities: ["f1"] } });
    await expect(assertAiAllowed({ feature: "NURSING_HANDOVER", facilityId: "f1" })).rejects.toMatchObject({ reason: "FACILITY_DISABLED" });
  });
});
