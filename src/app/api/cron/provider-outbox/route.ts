import { NextResponse } from "next/server";
import { monitoredCron } from "@/lib/monitoring";
import { forbidden } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";
import { processPartnerOutbox } from "@/lib/partner-outbox";

/** GET /api/cron/provider-outbox — delivers queued partner messages with retry and dead-lettering. Needs x-cron-secret. */
async function run(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw forbidden("Partner delivery is not configured");
  if (req.headers.get("x-cron-secret") !== secret) throw forbidden("Invalid cron secret");
  const result = await processPartnerOutbox();
  await writeAudit({ action: "PROVIDER_OUTBOX_PROCESSED", resourceType: "ProviderMessage", details: result, req });
  return NextResponse.json(result);
}
export const GET = monitoredCron("provider-outbox", run);
