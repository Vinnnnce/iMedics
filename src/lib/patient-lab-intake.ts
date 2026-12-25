import type { ResultFlag } from "@prisma/client";

export function computePatientLabFlag(
  value: number | null,
  referenceLow: number | null,
  referenceHigh: number | null,
): ResultFlag | null {
  if (value === null) return null;
  if (referenceLow !== null && value < referenceLow) return "LOW";
  if (referenceHigh !== null && value > referenceHigh) return "HIGH";
  if (referenceLow !== null && referenceHigh !== null) return "NORMAL";
  return null;
}
