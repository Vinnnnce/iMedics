import { describe, expect, it } from "vitest";
import { mergeTranscripts } from "./transcript";

describe("mergeTranscripts", () => {
  it("interleaves speakers by each track's offset", () => {
    expect(mergeTranscripts([
      { speaker: "Patient", offsetMs: 5000, text: "[00:00] My head hurts\n[00:10] Two days" },
      { speaker: "Doctor", offsetMs: 0, text: "[00:01] What is wrong?\n[00:12] Since when?" },
    ])).toBe("Doctor: What is wrong?\nPatient: My head hurts\nDoctor: Since when?\nPatient: Two days");
  });
});
