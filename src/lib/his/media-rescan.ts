import { prisma } from "@/lib/prisma";
import { scanObject } from "./media-storage";

/**
 * Re-scans medical media that was stored before a malware scanner was configured (or while it was
 * unavailable). Until a CLEAN verdict, such files stay quarantined: not viewable, not releasable to the
 * patient. Blueprint §11: "malware scanning ... controlled retention" in the secure upload pipeline.
 *
 * `scan` is injectable so the policy can be tested without a scanner or object storage.
 */
export type Verdict = Awaited<ReturnType<typeof scanObject>>;

export interface RescanSummary { examined: number; clean: number; infected: number; stillUnscanned: number; failed: number }

export async function rescanPendingMedia(limit = 100, scan: (key: string) => Promise<Verdict> = scanObject): Promise<RescanSummary> {
  const pending = await prisma.medicalMedia.findMany({
    where: { scanStatus: "NOT_SCANNED", deletedAt: null },
    orderBy: { createdAt: "asc" },
    take: Math.min(Math.max(limit, 1), 1000),
    select: { id: true, storageKey: true },
  });
  const summary: RescanSummary = { examined: pending.length, clean: 0, infected: 0, stillUnscanned: 0, failed: 0 };
  for (const item of pending) {
    let verdict: Verdict;
    try {
      verdict = await scan(item.storageKey);
    } catch {
      summary.failed += 1; // scanner unavailable or inconclusive: leave quarantined, try again next run
      continue;
    }
    if (verdict === "NOT_SCANNED") { summary.stillUnscanned += 1; continue; }
    // Only a still-unscanned row may be updated, so a concurrent run can never overwrite a verdict.
    const updated = await prisma.medicalMedia.updateMany({ where: { id: item.id, scanStatus: "NOT_SCANNED" }, data: { scanStatus: verdict } });
    if (updated.count === 1) summary[verdict === "CLEAN" ? "clean" : "infected"] += 1;
  }
  return summary;
}
