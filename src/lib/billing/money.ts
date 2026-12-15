/**
 * Money is handled in integer minor units (kobo) everywhere in billing logic, so totals never pick up
 * floating-point drift. Database columns are Decimal(14,2); conversion happens only at the boundary.
 */
export type Minor = number;

export function toMinor(value: { toString(): string } | number | string): Minor {
  const text = typeof value === "number" ? value.toFixed(2) : value.toString().trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) throw new RangeError(`Not a valid money amount: ${text}`);
  const negative = text.startsWith("-");
  const [whole, frac = ""] = text.replace("-", "").split(".");
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) throw new RangeError("Amount is too large");
  return negative ? -minor : minor;
}

/** Exact two-decimal string, suitable for a Decimal column. */
export function fromMinor(minor: Minor): string {
  if (!Number.isInteger(minor)) throw new RangeError("Minor units must be an integer");
  const negative = minor < 0;
  const abs = Math.abs(minor);
  return `${negative ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function formatMoney(minor: Minor, currency = "NGN"): string {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(minor / 100);
}
