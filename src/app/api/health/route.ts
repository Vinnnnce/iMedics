import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** Network-only probe used by the client to distinguish offline from degraded services. */
export async function HEAD() {
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Uptime probe for external monitors. Public by design, so it returns only coarse status and
 * latency: no versions, hostnames, counts or any patient data.
 */
export async function GET() {
  const started = Date.now();
  let database: "up" | "down" = "up";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = "down";
  }
  const ok = database === "up";
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", checks: { database }, latencyMs: Date.now() - started },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
