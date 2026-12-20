import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock("@clerk/nextjs/server", async (importOriginal) => ({
  ...await importOriginal<typeof import("@clerk/nextjs/server")>(),
  auth,
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { GET } from "./route";

describe("MFA verification endpoint", () => {
  beforeEach(() => auth.mockReset());

  it("requires an authenticated session", async () => {
    auth.mockResolvedValue({ userId: null });
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it.each([{ fva: [3, -1] }, { fva: [16, 1] }, { fva: [1, 11] }, { fva: undefined }])(
    "requests strict MFA reverification for an unverified or stale session: %s",
    async ({ fva }) => {
      auth.mockResolvedValue({ userId: "user-1", sessionClaims: { fva } });
      const response = await GET();
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toMatchObject({
        clerk_error: { reason: "reverification-error", metadata: { reverification: "strict_mfa" } },
      });
    },
  );

  it("confirms only a session with both factors inside the existing windows", async () => {
    auth.mockResolvedValue({ userId: "user-1", sessionClaims: { fva: [15, 10] } });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ verified: true });
  });
});
