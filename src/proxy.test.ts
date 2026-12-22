import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@clerk/nextjs/server", async (importOriginal) => ({
  ...await importOriginal<typeof import("@clerk/nextjs/server")>(),
  clerkMiddleware: (handler: unknown) => handler,
}));

import proxy from "./proxy";

describe("session task middleware", () => {
  it("allows anonymous visitors to see the public team page", async () => {
    const auth = Object.assign(vi.fn().mockResolvedValue({ userId: null }), { protect: vi.fn() });
    const result: Response = await Reflect.apply(proxy, undefined, [auth, new NextRequest("https://care.example/team")]);
    expect(result.headers.get("x-middleware-next")).toBe("1");
    expect(auth).not.toHaveBeenCalled();
  });

  it("allows staff to reach activation without exposing unrelated routes", async () => {
    const auth = Object.assign(vi.fn().mockResolvedValue({ userId: null }), { protect: vi.fn() });
    const run = (path: string): Promise<Response> => Reflect.apply(proxy, undefined, [auth, new NextRequest(`https://care.example${path}`)]);
    for (const path of ["/staff/activate", "/staff/activate/sign-up", "/staff/activate/sign-in"]) {
      expect((await run(path)).headers.get("x-middleware-next")).toBe("1");
    }
    await run("/staff/activate-private");
    expect(auth.protect).toHaveBeenCalledOnce();
  });

  it("allows a pending session to reach MFA setup without permitting protected pages", async () => {
    const auth = Object.assign(vi.fn().mockResolvedValue({ userId: null }), { protect: vi.fn() });
    const run = (req: NextRequest): Promise<Response> => Reflect.apply(proxy, undefined, [auth, req]);
    const setup = await run(new NextRequest("https://care.example/session-tasks/setup-mfa"));
    expect(setup.headers.get("x-middleware-next")).toBe("1");
    expect(auth).not.toHaveBeenCalled();

    await run(new NextRequest("https://care.example/admin"));
    expect(auth.protect).toHaveBeenCalledOnce();
  });
});
