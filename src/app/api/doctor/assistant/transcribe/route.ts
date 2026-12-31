import { NextResponse } from "next/server";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { withAuth } from "@/lib/api";
import { AiUnavailableError } from "@/lib/ai/errors";
import { geminiModel } from "@/lib/ai/gemini";
import { assertAiAllowed } from "@/lib/ai/governance";
import { AI_REQUEST_ACTION, enforceAiRateLimit } from "@/lib/ai/rate-limit";
import { writeAudit } from "@/lib/audit";
import { doctorAssistantEnabled, MAX_COMMAND_LENGTH, MAX_VOICE_BYTES } from "@/lib/assistant/features";
import { ApiError, badRequest, notFound } from "@/lib/errors";
import { GeminiTranscriptionAdapter } from "@/lib/speech/transcription";

const FORMATS = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/wav": "wav" } as const;

// POST /api/doctor/assistant/transcribe — a short voice request to text. The audio is not stored.
export const POST = withAuth(["DOCTOR"], async (req, { user }) => {
  if (!doctorAssistantEnabled()) throw notFound("Not found");
  await getVerifiedDoctorProfile(user);

  const type = req.headers.get("content-type")?.split(";")[0] ?? "";
  const audioFormat = FORMATS[type as keyof typeof FORMATS];
  if (!audioFormat) throw badRequest("Unsupported audio format");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_VOICE_BYTES) throw new ApiError(413, "The recording is too long");
  const audio = new Uint8Array(await req.arrayBuffer());
  if (audio.byteLength === 0) throw badRequest("The recording is empty");
  if (audio.byteLength > MAX_VOICE_BYTES) throw new ApiError(413, "The recording is too long");

  const adapter = new GeminiTranscriptionAdapter();
  if (!adapter.isConfigured()) throw new ApiError(503, "Voice input is not configured. Type your request instead.");
  await assertAiAllowed({ feature: "DOCTOR_ASSISTANT", model: geminiModel() });
  await enforceAiRateLimit(user.id);
  await writeAudit({ userId: user.id, actorRole: user.role, action: AI_REQUEST_ACTION, resourceType: "AssistantVoice", req });

  try {
    const transcript = await adapter.transcribe({ sessionId: user.id, language: "en-NG", audioFormat }, audio);
    const text = transcript.replace(/^\[\d+:\d+\]\s*/gm, "").replace(/\s+/g, " ").trim().slice(0, MAX_COMMAND_LENGTH);
    return NextResponse.json({ text });
  } catch (error) {
    if (error instanceof AiUnavailableError) throw new ApiError(503, "I couldn't hear that. Try again or type it.");
    throw error;
  }
}, { rateLimit: { scope: "assistant-voice", limit: 10, windowSeconds: 60 } });
