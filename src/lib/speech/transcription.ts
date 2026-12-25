export type TranscriptionProvider = "MANUAL" | "WISPR" | "OTHER";

export interface TranscriptionRequest {
  sessionId: string;
  language: string;
  audioFormat?: "webm" | "mp4" | "wav";
}

export interface TranscriptionAdapter {
  readonly provider: TranscriptionProvider;
  isConfigured(): boolean;
  transcribe(request: TranscriptionRequest, audio: Uint8Array): Promise<string>;
}

export class UnconfiguredTranscriptionAdapter implements TranscriptionAdapter {
  readonly provider: TranscriptionProvider = "OTHER";

  isConfigured(): boolean {
    return false;
  }

  async transcribe(request: TranscriptionRequest, audio: Uint8Array): Promise<string> {
    void request;
    void audio;
    throw new Error("A live transcription provider is not configured");
  }
}

export class ManualTranscriptionAdapter implements TranscriptionAdapter {
  readonly provider: TranscriptionProvider = "MANUAL";

  isConfigured(): boolean {
    return true;
  }

  async transcribe(request: TranscriptionRequest, audio: Uint8Array): Promise<string> {
    void request;
    void audio;
    throw new Error("Manual transcription accepts text only");
  }
}

/**
 * Wispr is provider-neutral at the application boundary. It remains disabled
 * until Wispr access, contract, data-residency and healthcare terms are approved.
 * Credentials and audio payloads never leave through browser code.
 */
export class WisprTranscriptionAdapter implements TranscriptionAdapter {
  readonly provider: TranscriptionProvider = "WISPR";

  isConfigured(): boolean {
    return Boolean(process.env.WISPR_API_KEY && process.env.WISPR_API_URL);
  }

  async transcribe(request: TranscriptionRequest, audio: Uint8Array): Promise<string> {
    void request;
    void audio;
    throw new Error("Wispr transcription is not enabled");
  }
}

export function getConfiguredTranscriptionAdapter(): TranscriptionAdapter {
  if (process.env.WISPR_API_KEY && process.env.WISPR_API_URL) {
    const wispr = new WisprTranscriptionAdapter();
    if (wispr.isConfigured()) return wispr;
  }
  return new UnconfiguredTranscriptionAdapter();
}
