import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ latency: vi.fn(), query: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/guards", () => ({ requirePageRole: vi.fn().mockResolvedValue({ id: "admin" }) }));
vi.mock("@/lib/superadmin/access", () => ({ requireSectionPage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/superadmin/windows", () => ({ measureDatabaseLatency: mocks.latency }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, securityIncident: { count: mocks.count } } }));

import SystemHealthPage from "./page";

beforeEach(() => vi.clearAllMocks());

it("renders an unavailable status without querying the unreachable database again", async () => {
  mocks.latency.mockRejectedValueOnce(new Error("offline"));
  const html = renderToStaticMarkup(await SystemHealthPage());
  expect(html).toContain("Unreachable");
  expect(html).toContain("Unavailable");
  expect(mocks.query).not.toHaveBeenCalled();
  expect(mocks.count).not.toHaveBeenCalled();
});
