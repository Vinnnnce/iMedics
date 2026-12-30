import { AiUnavailableError } from "./errors";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.8-flash";

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/** Server-side only: the key is never sent to the browser. Callers must pass the governance gate first. */
export async function generateGemini(input: { system: string; parts: GeminiPart[]; json?: boolean; maxTokens: number; timeoutMs: number }): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new AiUnavailableError("AI is not configured");

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/${encodeURIComponent(geminiModel())}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.system }] },
        contents: [{ role: "user", parts: input.parts }],
        generationConfig: { maxOutputTokens: input.maxTokens, ...(input.json ? { responseMimeType: "application/json" } : {}) },
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
  } catch {
    throw new AiUnavailableError("AI service is unreachable");
  }
  if (!response.ok) {
    console.error("Gemini returned status", response.status);
    throw new AiUnavailableError("AI service returned an error");
  }
  const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("");
  // A cut-off transcript or note must not pass as complete.
  if (!text || candidate?.finishReason === "MAX_TOKENS") throw new AiUnavailableError("AI service returned an incomplete response");
  return text;
}
