import { expect, it, vi } from "vitest";

vi.mock("../prisma", () => ({ prisma: {} }));

import { daysUntil } from "./licences";

it("counts whole days to expiry and treats past dates as expired", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  expect(daysUntil(new Date("2026-06-11T12:00:00Z"), now)).toBe(10);
  expect(daysUntil(new Date("2026-06-01T00:00:00Z"), now)).toBeLessThanOrEqual(0);
});
