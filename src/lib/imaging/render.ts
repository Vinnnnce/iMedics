/** Pure image maths for the viewer: modality LUT, window/level, invert, and calibrated measurements. */
import type { DicomInfo } from "./dicom";

/** Window/level to 8-bit grey. Applies the modality (rescale) LUT first; MONOCHROME1 is inverted by the caller flag. */
export function windowLevelToGrey(samples: ArrayLike<number>, info: Pick<DicomInfo, "rescaleSlope" | "rescaleIntercept" | "photometric">, center: number, width: number, invert = false): Uint8ClampedArray {
  const out = new Uint8ClampedArray(samples.length);
  const w = Math.max(1, width);
  const low = center - 0.5 - (w - 1) / 2, high = center - 0.5 + (w - 1) / 2;
  const flip = invert !== (info.photometric === "MONOCHROME1");
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] * info.rescaleSlope + info.rescaleIntercept;
    let g = v <= low ? 0 : v > high ? 255 : ((v - (center - 0.5)) / (w - 1) + 0.5) * 255;
    if (flip) g = 255 - g;
    out[i] = g;
  }
  return out;
}

/** A sensible default window when the file does not carry one: full range of the data. */
export function autoWindow(samples: ArrayLike<number>, info: Pick<DicomInfo, "rescaleSlope" | "rescaleIntercept">): { center: number; width: number } {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < samples.length; i++) { const v = samples[i] * info.rescaleSlope + info.rescaleIntercept; if (v < min) min = v; if (v > max) max = v; }
  if (!Number.isFinite(min)) return { center: 0, width: 1 };
  return { center: (min + max) / 2, width: Math.max(1, max - min) };
}

export interface Point { x: number; y: number }
/** Distance between two image-pixel points in millimetres when PixelSpacing exists, otherwise in pixels (flagged). */
export function measureDistance(a: Point, b: Point, spacing: [number, number] | null): { value: number; unit: "mm" | "px" } {
  if (!spacing) return { value: Math.hypot(b.x - a.x, b.y - a.y), unit: "px" };
  const [rowSpacing, colSpacing] = spacing; // PixelSpacing = [row spacing (y), column spacing (x)]
  return { value: Math.hypot((b.x - a.x) * colSpacing, (b.y - a.y) * rowSpacing), unit: "mm" };
}

export function clampZoom(zoom: number): number { return Math.min(16, Math.max(0.1, zoom)); }
