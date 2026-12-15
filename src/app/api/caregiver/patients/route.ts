import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api";
import { patientsICareFor } from "@/lib/caregiver/service";

// GET /api/caregiver/patients — people who currently share part of their record with you.
export const GET = withAuth(["PATIENT"], async (_req, { user }) => {
  return NextResponse.json({ patients: await patientsICareFor(user.id) });
});
