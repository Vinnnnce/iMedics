import { beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { listFacilityDocuments } from "./facility-documents";

vi.mock("@/lib/prisma", () => ({ prisma: { patientDocument: { findMany: vi.fn() } } }));

const row = (id: string) => ({
  id, category: "OTHER", title: `Document ${id}`, issuedOn: null, notes: null,
  createdAt: new Date("2026-01-01"), issuingFacilityId: "f1",
  patient: { firstName: "Test", lastName: "Patient", caseNumber: "C1" }, uploader: { name: "Test" },
});

beforeEach(() => vi.resetAllMocks());

it("keeps issued and shared pagination facility-scoped and advances the cursor", async () => {
  vi.mocked(prisma.patientDocument.findMany)
    .mockResolvedValueOnce([row("d1"), row("d2")] as never)
    .mockResolvedValueOnce([row("d2")] as never);
  const first = await listFacilityDocuments({ facilityId: "f1", limit: 1 });
  expect(first.documents.map((d) => d.id)).toEqual(["d1"]);
  expect(first.nextCursor).toBe("d1");
  expect(prisma.patientDocument.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
    where: { AND: [{ OR: [{ issuingFacilityId: "f1" }, { facilityShares: { some: { facilityId: "f1", revokedAt: null } } }] }, { deletedAt: null }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 2,
  }));
  const second = await listFacilityDocuments({ facilityId: "f1", limit: 1, cursor: first.nextCursor! });
  expect(prisma.patientDocument.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({ cursor: { id: "d1" }, skip: 1 }));
  expect(second.documents.map((d) => d.id)).toEqual(["d2"]);
  expect(second.nextCursor).toBeNull();
});
