import { NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { parseBody, withAuth } from "@/lib/api";
import { AiUnavailableError } from "@/lib/ai/errors";
import { ApiError, notFound } from "@/lib/errors";
import { doctorAssistantEnabled, MAX_COMMAND_LENGTH } from "@/lib/assistant/features";
import { runCommand, runTool } from "@/lib/assistant/service";

const schema = z.union([
  z.object({ command: z.string().trim().min(2).max(MAX_COMMAND_LENGTH) }),
  z.object({ tool: z.string().max(40), patientId: z.uuid(), args: z.record(z.string(), z.unknown()).default({}) }),
]);

// POST /api/doctor/assistant — a typed request, or the doctor's answer to "which patient?".
export const POST = withAuth(["DOCTOR"], async (req, { user }) => {
  if (!doctorAssistantEnabled()) throw notFound("Not found");
  const doctor = await getVerifiedDoctorProfile(user);
  const body = await parseBody(req, schema);
  const ctx = { user, doctorId: doctor.id };
  try {
    return NextResponse.json("command" in body ? await runCommand(ctx, body.command, req) : await runTool(ctx, body, req));
  } catch (error) {
    if (error instanceof AiUnavailableError) throw new ApiError(503, error.message);
    throw error;
  }
}, { rateLimit: { scope: "doctor-assistant", limit: 30, windowSeconds: 60 } });
