import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api";
import { sendTestNotification } from "@/lib/notifications/self-test";

// POST /api/notifications/test — send the caller a test notification and report each channel.
export const POST = withAuth(null, async (_req, { user }) => NextResponse.json(await sendTestNotification(user)), {
  rateLimit: { scope: "notification-test", limit: 5, windowSeconds: 10 * 60 },
});
