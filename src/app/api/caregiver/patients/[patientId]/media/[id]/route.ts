import { NextResponse } from "next/server";
import { withAuth, parseId } from "@/lib/api";
import { caregiverMediaLink } from "@/lib/caregiver/files";

// GET /api/caregiver/patients/[patientId]/media/[id] — short-lived download link for a released, scanned-clean
// file in a section the patient chose to share.
export const GET = withAuth<{ patientId: string; id: string }>(["PATIENT"], async (req, { user, params }) => {
  const p = await params;
  return NextResponse.json(await caregiverMediaLink(user, parseId(p.patientId), parseId(p.id), req));
});
