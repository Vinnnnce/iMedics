import { randomBytes } from "node:crypto";

// Unambiguous characters only (no 0/O, 1/I).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Generate a human-friendly, unguessable case number, e.g. "MC-7K3Q9X". */
export function generateCaseNumber(): string {
  // shortcut: 6 characters is ~1e9 values; lengthen if patients approach six figures.
  const bytes = randomBytes(6);
  let suffix = "";
  for (const byte of bytes) suffix += ALPHABET[byte % ALPHABET.length];
  return `MC-${suffix}`;
}
