import { auth, reverificationErrorResponse } from "@clerk/nextjs/server";
import { hasFreshSecondFactor } from "@/lib/security/mfa-policy";

export async function GET() {
  const session = await auth();
  const headers = { "Cache-Control": "private, no-store" };
  if (!session.userId) {
    return Response.json({ error: "Authentication required" }, { status: 401, headers });
  }
  if (!hasFreshSecondFactor(session.sessionClaims?.fva)) {
    const response = reverificationErrorResponse("strict_mfa");
    response.headers.set("Cache-Control", headers["Cache-Control"]);
    return response;
  }
  return Response.json({ verified: true }, { headers });
}
