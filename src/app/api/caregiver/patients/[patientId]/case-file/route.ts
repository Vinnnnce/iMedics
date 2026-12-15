import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { caregiverCaseFile } from "@/lib/caregiver/service";

// GET /api/caregiver/patients/[patientId]/case-file — the released record, limited to the sections the
// patient chose, for as long as the grant is accepted, unexpired and unrevoked. Otherwise: not found.
export const GET = withAuth<{ patientId: string }>(["PATIENT"], async (req, { user, params }) => {
  const patientId = parseId((await params).patientId);
  return NextResponse.json(await caregiverCaseFile(user, patientId, req));
});
