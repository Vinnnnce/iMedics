import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { callReport } from "@/lib/calls/report";
import { requireAdminPermission } from "@/lib/superadmin/access";

const querySchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(30) });

export const GET = withAuth(["ADMIN"], async (req, { user }) => {
  await requireAdminPermission(user, "SUPPORT", "VIEW");
  const { days } = parseQuery(req, querySchema);
  return NextResponse.json(await callReport(days));
});
