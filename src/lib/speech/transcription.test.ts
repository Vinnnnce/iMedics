import { afterEach, describe, expect, it } from "vitest";
import {
  getConfiguredTranscriptionAdapter,
  ManualTranscriptionAdapter,
  UnconfiguredTranscriptionAdapter,
  WisprTranscriptionAdapter,
} from "./transcription";

afterEach(() => {
  delete process.env.WISPR_API_KEY;
  delete process.env.WISPR_API_URL;
});

describe("transcription provider adapter", () => {
  it("fails closed when no provider is configured", () => {
    expect(getConfiguredTranscriptionAdapter()).toBeInstanceOf(UnconfiguredTranscriptionAdapter);
  });

  it("does not enable Wispr without both API settings", () => {
    process.env.WISPR_API_KEY = "test-key";
    delete process.env.WISPR_API_URL;
    expect(new WisprTranscriptionAdapter().isConfigured()).toBe(false);
  });

  it("allows manual text entry without a live provider", () => {
    const adapter = new ManualTranscriptionAdapter();
    expect(adapter.isConfigured()).toBe(true);
    expect(adapter.provider).toBe("MANUAL");
  });

  it("does not leak credentials or perform a live call before implementation approval", async () => {
    process.env.WISPR_API_KEY = "test-key";
    process.env.WISPR_API_URL = "https://example.invalid/transcribe";
    const adapter = new WisprTranscriptionAdapter();
    expect(adapter.isConfigured()).toBe(true);
    await expect(
      adapter.transcribe({ sessionId: "session-1", language: "en" }, new Uint8Array([1, 2, 3])),
    ).rejects.toThrow("not enabled");
  });
});
