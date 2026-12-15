/**
 * Operator job: scan medical media stored before a malware scanner was configured.
 * Needs MALWARE_SCAN_URL (and MALWARE_SCAN_TOKEN) plus the storage settings the application uses.
 * Usage: npx tsx scripts/rescan-media.mts [--limit=100]
 */
import { rescanPendingMedia } from "../src/lib/his/media-rescan";

if (!process.env.MALWARE_SCAN_URL) throw new Error("MALWARE_SCAN_URL is not set: files would stay NOT_SCANNED. Configure the scanner first.");
const limit = Number(process.argv.find((a) => a.startsWith("--limit="))?.slice(8) ?? 100);
const summary = await rescanPendingMedia(Number.isInteger(limit) ? limit : 100);
console.log(JSON.stringify(summary));
process.exit(summary.failed > 0 ? 1 : 0);
