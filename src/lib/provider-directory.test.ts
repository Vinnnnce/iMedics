import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({ partnerOrganisation: { findMany: vi.fn(), count: vi.fn() } }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
import { assertProviderAuthorised, listAuthorisedProviders } from "./provider-directory";

const partner = (over: Record<string, unknown>) => ({ id: "p1", linkedFacilityId: "lab-1", name: "City Lab", branchName: null, kind: "LABORATORY", relationship: "CONTRACTED_PROVIDER", operatingStatus: "OPEN", serviceCatalogue: [], connections: [{ status: "ACTIVE", scopes: { ORDERS: true } }], ...over });
beforeEach(() => vi.clearAllMocks());

describe("provider directory", () => {
  it("lists only partners with an ACTIVE connection that grants the scope", async () => {
    prismaMock.partnerOrganisation.findMany.mockResolvedValue([
      partner({}),
      partner({ id: "p2", linkedFacilityId: "lab-2", connections: [{ status: "SUSPENDED", scopes: { ORDERS: true } }] }),
      partner({ id: "p3", linkedFacilityId: "lab-3", connections: [{ status: "ACTIVE", scopes: { RESULTS: true } }] }),
      partner({ id: "p4", linkedFacilityId: "lab-4", connections: [] }),
    ]);
    expect((await listAuthorisedProviders("h", "LABORATORY")).map((p) => p.facilityId)).toEqual(["lab-1"]);
  });
  it("keeps legacy behaviour when the hospital has no partners of that kind", async () => {
    prismaMock.partnerOrganisation.count.mockResolvedValue(0);
    await expect(assertProviderAuthorised("h", "any-lab", "LABORATORY")).resolves.toBeUndefined();
  });
  it("enforces managed routing once partners exist", async () => {
    prismaMock.partnerOrganisation.count.mockResolvedValue(2);
    prismaMock.partnerOrganisation.findMany.mockResolvedValue([partner({})]);
    await expect(assertProviderAuthorised("h", "lab-1", "LABORATORY")).resolves.toBeUndefined();
    await expect(assertProviderAuthorised("h", "lab-9", "LABORATORY")).rejects.toThrow(/not an authorised partner/);
  });
});
