import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { requireFacilityAccess } from "@/lib/facility-auth";
import { requireFacilityKind } from "@/lib/modules/access-matrix";
import { loadRegister } from "@/lib/census/register";

const querySchema = z.object({
  status: z.enum(["ACTIVE", "DISCHARGED", "TRANSFERRED", "CANCELLED", "ALL"]).default("ACTIVE"),
  departmentId: z.string().uuid().optional(),
  subdepartmentId: z.string().uuid().optional(),
  wardId: z.string().uuid().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

// GET /api/facility/census — the patient register, built from real admission,
// ward, bed, encounter and operation records.
export const GET = withAuth(null, async (req, { user }) => {
  const access = await requireFacilityAccess(user, "REGISTER_PATIENTS", req);
  await requireFacilityKind(access, ["HOSPITAL"]);
  const q = parseQuery(req, querySchema);
  const patients = await loadRegister(access.facility.id, q);
  return NextResponse.json({ patients, count: patients.length });
});
