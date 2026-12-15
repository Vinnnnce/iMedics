import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseBody } from "@/lib/api";
import { clientFingerprint, enforceRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const schema = z.object({
  adId: z.string().uuid(),
  kind: z.enum(["IMPRESSION", "CLICK"]),
  placement: z.enum([
    "NAVBAR_SERVICES", "NAVBAR_PLATFORM", "NAVBAR_RESOURCES", "NAVBAR_ABOUT",
    "LOGIN", "SIGNUP", "SIDEBAR_PATIENT", "SIDEBAR_DOCTOR", "SIDEBAR_FACILITY",
    "FOOTER", "SIDEBAR", "DASHBOARD", "HOMEPAGE_CAROUSEL", "HOMEPAGE_BANNER",
  ]),
  device: z.enum(["desktop", "tablet", "mobile"]).default("desktop"),
  path: z.string().trim().max(200).optional(),
});

/**
 * POST /api/public/promotions/event — privacy-respecting impression/click
 * analytics. The request carries no account or clinical data; the client IP is
 * hashed by the rate limiter and never stored on the event.
 */
export async function POST(req: Request) {
  let body: z.infer<typeof schema>;
  try {
    body = await parseBody(req, schema);
  } catch {
    return NextResponse.json({ error: "Invalid event" }, { status: 400 });
  }
  try {
    await enforceRateLimit(
      { scope: "ad-event", limit: 120, windowSeconds: 60 },
      `ad:${clientFingerprint(req)}`,
    );
  } catch {
    return NextResponse.json({ ok: true }, { status: 202 });
  }

  const ad = await prisma.ad.findUnique({ where: { id: body.adId }, select: { id: true, placement: true } });
  if (!ad || ad.placement !== body.placement) return NextResponse.json({ ok: true }, { status: 202 });

  await prisma.$transaction([
    prisma.adEvent.create({
      data: {
        adId: ad.id,
        kind: body.kind,
        placement: ad.placement,
        device: body.device,
        path: body.path?.startsWith("/") ? body.path : undefined,
      },
    }),
    prisma.ad.update({
      where: { id: ad.id },
      data: body.kind === "CLICK" ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } },
    }),
  ]);

  return NextResponse.json({ ok: true }, { status: 202 });
}
