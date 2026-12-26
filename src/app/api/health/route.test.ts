import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { $queryRaw: mocks.queryRaw },
}));

import { GET, HEAD } from "./route";

beforeEach(() => {
  vi.clearAllMocks();
});

it("answers the connectivity probe without depending on the database", async () => {
  const response = await HEAD();

  expect(response.status).toBe(204);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(mocks.queryRaw).not.toHaveBeenCalled();
});

it("keeps the GET health check tied to database availability", async () => {
  mocks.queryRaw.mockRejectedValue(new Error("database unavailable"));

  const response = await GET();

  expect(response.status).toBe(503);
  await expect(response.json()).resolves.toMatchObject({
    status: "degraded",
    checks: { database: "down" },
  });
});
