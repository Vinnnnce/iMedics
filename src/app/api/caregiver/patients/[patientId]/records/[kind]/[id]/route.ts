import { NextResponse } from "next/server";
import { z } from "zod";
import { withAuth, parseId } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { caregiverRecordDetail } from "@/lib/caregiver/service";

const kindSchema = z.enum(["lab", "consultation", "prescription"]);

// GET /api/caregiver/patients/[patientId]/records/[kind]/[id] — one released lab result, consultation or prescription,
// showing only what the patient themselves sees, and only if the grant covers its section.
export const GET = withAuth<{ patientId: string; kind: string; id: string }>(["PATIENT"], async (req, { user, params }) => {
  const p = await params;
  const kind = kindSchema.safeParse(p.kind);
  if (!kind.success) throw badRequest("Unknown record type");
  return NextResponse.json(await caregiverRecordDetail(user, parseId(p.patientId), kind.data, parseId(p.id), req));
});
