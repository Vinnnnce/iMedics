import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany, updateMany } = vi.hoisted(() => ({ findMany: vi.fn(), updateMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { medicalMedia: { findMany, updateMany } } }));
vi.mock("./media-storage", () => ({ scanObject: vi.fn() }));

import { rescanPendingMedia } from "./media-rescan";

const rows = (...keys: string[]) => keys.map((k, i) => ({ id: `m${i}`, storageKey: k }));

describe("rescanPendingMedia", () => {
  beforeEach(() => { findMany.mockReset(); updateMany.mockReset(); updateMany.mockResolvedValue({ count: 1 }); });

  it("marks verdicts and counts them", async () => {
    findMany.mockResolvedValue(rows("a", "b"));
    const summary = await rescanPendingMedia(10, async (k) => (k === "a" ? "CLEAN" : "INFECTED"));
    expect(summary).toEqual({ examined: 2, clean: 1, infected: 1, stillUnscanned: 0, failed: 0 });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "m0", scanStatus: "NOT_SCANNED" }, data: { scanStatus: "CLEAN" } });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "m1", scanStatus: "NOT_SCANNED" }, data: { scanStatus: "INFECTED" } });
  });

  it("leaves a file quarantined when the scanner is not configured or fails", async () => {
    findMany.mockResolvedValue(rows("a", "b", "c"));
    const summary = await rescanPendingMedia(10, async (k) => { if (k === "b") throw new Error("scanner down"); return "NOT_SCANNED"; });
    expect(summary).toMatchObject({ examined: 3, clean: 0, infected: 0, stillUnscanned: 2, failed: 1 });
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("never overwrites a verdict recorded by a concurrent run", async () => {
    findMany.mockResolvedValue(rows("a"));
    updateMany.mockResolvedValue({ count: 0 });
    const summary = await rescanPendingMedia(10, async () => "CLEAN");
    expect(summary.clean).toBe(0);
  });

  it("only ever selects unscanned, undeleted files, within a bounded batch", async () => {
    findMany.mockResolvedValue([]);
    await rescanPendingMedia(99_999, async () => "CLEAN");
    expect(findMany.mock.calls[0][0]).toMatchObject({ where: { scanStatus: "NOT_SCANNED", deletedAt: null }, take: 1000 });
  });
});
