/**
 * Read-only reconciliation report for legacy laboratory results and the
 * canonical investigation pipeline. It never creates, updates or deletes
 * clinical records.
 *
 * Usage:
 *   npx tsx scripts/reconcile-investigation-results.ts
 *
 * Set DATABASE_URL to a read-only database connection. The report is intended
 * for clinical review before any legacy write freeze or signed-record cutover.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { setDefaultAutoSelectFamily } from "node:net";
import { isLegacyReportRepresented } from "../src/lib/investigations/records";

setDefaultAutoSelectFamily(false);
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

type Report = {
  patientId: string;
  legacyId: string;
  name: string;
  date: Date;
  status: string;
  representativeCanonicalCount: number;
};

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the source database.");

  const [legacy, canonical] = await Promise.all([
    prisma.labResult.findMany({
      where: { status: { not: "REJECTED" } },
      select: {
        id: true,
        patientId: true,
        panelType: true,
        testDate: true,
        verifiedAt: true,
        status: true,
      },
      orderBy: { testDate: "desc" },
    }),
    prisma.investigation_results.findMany({
      where: { status: "RELEASED" },
      select: {
        released_at: true,
        investigation_order_items: {
          select: {
            name_snapshot: true,
            investigation_orders: { select: { patient_id: true } },
          },
        },
      },
    }),
  ]);

  const canonicalByPatient = new Map<string, Array<{ name: string; releasedAt: Date }>>();
  for (const report of canonical) {
    if (!report.released_at) continue;
    const patientId = report.investigation_order_items.investigation_orders.patient_id;
    const list = canonicalByPatient.get(patientId) ?? [];
    list.push({
      name: report.investigation_order_items.name_snapshot,
      releasedAt: report.released_at,
    });
    canonicalByPatient.set(patientId, list);
  }

  const rows: Report[] = [];
  for (const legacyRow of legacy) {
    const legacyDate = legacyRow.verifiedAt ?? legacyRow.testDate;
    const canonicalReports = canonicalByPatient.get(legacyRow.patientId) ?? [];
    const represented = isLegacyReportRepresented(legacyRow.panelType, legacyDate, canonicalReports);
    const normalizedLegacyName = legacyRow.panelType.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const representativeCanonicalCount = canonicalReports.filter((report) =>
      report.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === normalizedLegacyName &&
      Math.abs(report.releasedAt.getTime() - legacyDate.getTime()) <= 24 * 60 * 60 * 1000,
    ).length;
    if (legacyRow.status === "VERIFIED" && represented) continue;
    rows.push({
      patientId: legacyRow.patientId,
      legacyId: legacyRow.id,
      name: legacyRow.panelType,
      date: legacyDate,
      status: legacyRow.status,
      representativeCanonicalCount,
    });
  }

  const summary = {
    legacyRows: legacy.length,
    verifiedLegacyRows: legacy.filter((row) => row.status === "VERIFIED").length,
    canonicalReleasedReports: canonical.length,
    unmatchedOrPendingLegacyRows: rows.length,
    pendingOrUnverified: rows.filter((row) => row.status !== "VERIFIED").length,
    unmatchedVerified: rows.filter((row) => row.status === "VERIFIED").length,
  };

  console.log(JSON.stringify({
    summary,
    rows: rows.slice(0, 500).map((row) => ({
      ...row,
      date: row.date.toISOString(),
    })),
  }, null, 2));
  await prisma.$disconnect();
}

main().catch(async (error) => {
  await prisma.$disconnect();
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
