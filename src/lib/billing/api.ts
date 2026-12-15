import { z } from "zod";
import { badRequest } from "@/lib/errors";
import { toMinor, type Minor } from "./money";

/** Amounts arrive as naira (a number or a decimal string with at most two places) and become integer kobo. */
export const moneyInput = z.union([z.number(), z.string()]).transform((value, ctx): Minor => {
  try {
    return toMinor(value);
  } catch {
    ctx.addIssue({ code: "custom", message: "Enter an amount in naira with at most two decimal places" });
    return z.NEVER;
  }
});

export const lineInput = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().int().min(1).max(10_000),
  unitPrice: moneyInput,
  discount: moneyInput.optional(),
  sourceType: z.string().trim().max(40).optional(),
  sourceId: z.string().uuid().optional(),
});

export const newInvoiceBody = z.object({
  patientId: z.string().uuid(),
  encounterId: z.string().uuid().optional(),
  dueAt: z.coerce.date().optional(),
  lines: z.array(lineInput).min(1).max(100),
});

export const PAYMENT_METHODS = ["CASH", "POS", "BANK_TRANSFER", "CARD", "INSURANCE", "OTHER"] as const;

export const paymentBody = z.object({
  amount: moneyInput,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(120).optional(),
});

export const refundBody = z.object({
  paymentId: z.string().uuid(),
  amount: moneyInput,
  reason: z.string().trim().min(3).max(300),
});

export const voidBody = z.object({ reason: z.string().trim().min(3).max(300) });

/** `Idempotency-Key` header: lets a client safely retry a payment or refund after a network failure. */
export function idempotencyKey(req: Request): string | null {
  const raw = req.headers.get("idempotency-key")?.trim();
  if (!raw) return null;
  if (raw.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(raw)) throw badRequest("Idempotency-Key must be 1-80 letters, digits or . _ : -");
  return raw;
}
