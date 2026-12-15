/** The AI service is unreachable, misconfigured, disabled or returned something unusable. */
export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiUnavailableError";
  }
}

/** AI was switched off by governance policy (blueprint §9: disabled by default, kill switch per feature/organisation/model). */
export class AiDisabledError extends AiUnavailableError {
  constructor(public readonly reason: AiDenyReason) {
    super(AI_DENY_MESSAGE[reason]);
    this.name = "AiDisabledError";
  }
}

export type AiDenyReason = "NOT_ENABLED" | "FEATURE_DISABLED" | "FACILITY_DISABLED" | "MODEL_DISABLED";

export const AI_DENY_MESSAGE: Record<AiDenyReason, string> = {
  NOT_ENABLED: "AI assistance has not been enabled for this platform.",
  FEATURE_DISABLED: "This AI feature has been switched off.",
  FACILITY_DISABLED: "AI assistance has been switched off for this organisation.",
  MODEL_DISABLED: "The configured AI model has been switched off.",
};
