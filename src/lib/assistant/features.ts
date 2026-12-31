/** The doctor's assistant. Off unless switched on; AI governance must also allow DOCTOR_ASSISTANT. */
export const doctorAssistantEnabled = () => process.env.NEXT_PUBLIC_FEATURE_DOCTOR_ASSISTANT === "true";

export const MAX_COMMAND_LENGTH = 500;
export const MAX_VOICE_BYTES = 2 * 1024 * 1024;
export const MAX_VOICE_SECONDS = 30;
