import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { monitoredCron } from "@/lib/monitoring";
import { purgeExpiredCallAudio } from "@/lib/calls/recording";

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

/** Deletes call audio that no signed note has removed within the retention limit. Idempotent. */
async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await purgeExpiredCallAudio());
}

export const GET = monitoredCron("call-audio-retention", run);
