import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { isManagedRouting, listAuthorisedProviders } from "@/lib/provider-directory";

const schema = z.object({ kind: z.enum(["LABORATORY", "DIAGNOSTIC", "PHARMACY"]), scope: z.enum(["ORDERS", "RESULTS", "PRESCRIPTIONS", "IMAGING_STUDIES"]).default("ORDERS") });

// GET /api/facility/provider-directory?kind=LABORATORY — authorised providers for the order form selector.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "REGISTER_PATIENTS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const { kind, scope } = parseQuery(req, schema);
  const [providers, managed] = await Promise.all([listAuthorisedProviders(access.facility.id, kind, scope), isManagedRouting(access.facility.id, kind)]);
  // managed=true means the hospital keeps a partner directory, so orders may only go to these providers.
  return NextResponse.json({ providers, managed });
});
