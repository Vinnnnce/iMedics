export interface SpeakerTrack {
  speaker: string;
  /** Milliseconds on the room's shared clock. */
  offsetMs: number;
  text: string;
}

/** Interleaves per-speaker transcripts into one conversation using each track's start offset. */
export function mergeTranscripts(tracks: SpeakerTrack[]): string {
  const start = Math.min(...tracks.map((t) => t.offsetMs));
  const lines = tracks.flatMap((track) => {
    let at = track.offsetMs - start;
    return track.text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
      const stamp = line.match(/^\[(\d+):(\d{2})\]\s*/);
      if (stamp) at = track.offsetMs - start + (Number(stamp[1]) * 60 + Number(stamp[2])) * 1000;
      return { at, text: `${track.speaker}: ${stamp ? line.slice(stamp[0].length) : line}` };
    });
  });
  return lines.sort((a, b) => a.at - b.at).map((l) => l.text).join("\n");
}
