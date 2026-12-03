import { NextResponse } from "next/server";
import { getPromotion, PUBLIC_SLOTS } from "@/lib/cms/store";
import { clientFingerprint, enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/promotions?slot=NAVBAR_SERVICES&audience=PATIENT
 *
 * Returns the active promotion for one slot. This endpoint is intentionally
 * limited to first-party promotional content: it never reads or returns
 * patient, clinical or account data.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const slot = url.searchParams.get("slot") ?? "";
  const audience = url.searchParams.get("audience");
  if (!PUBLIC_SLOTS.includes(slot as (typeof PUBLIC_SLOTS)[number])) {
    return NextResponse.json({ error: "Unknown slot" }, { status: 400 });
  }
  try {
    await enforceRateLimit(RATE_LIMITS.search, `promo:${clientFingerprint(req)}`);
  } catch {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  const allowedAudience = audience && ["PATIENT", "DOCTOR", "FACILITY"].includes(audience) ? audience : null;
  const promotion = await getPromotion(slot as (typeof PUBLIC_SLOTS)[number], allowedAudience);
  return NextResponse.json(
    { promotion },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}
