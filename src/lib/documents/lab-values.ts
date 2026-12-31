import { z } from "zod";
import { computePatientLabFlag } from "@/lib/patient-lab-intake";

export const labValueSchema = z.object({
  code: z.string().trim().min(1).max(50).optional(),
  name: z.string().trim().min(1).max(200),
  value: z.string().trim().min(1).max(100),
  unit: z.string().trim().max(50).optional(),
  refLow: z.union([z.number().finite(), z.string().trim().max(50)]).optional(),
  refHigh: z.union([z.number().finite(), z.string().trim().max(50)]).optional(),
});

function numericValue(value: number | string | undefined): number | null {
  if (value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

export function toLabValueRow(row: z.infer<typeof labValueSchema>) {
  const numeric = numericValue(row.value);
  const low = numericValue(row.refLow);
  const high = numericValue(row.refHigh);
  return {
    code: row.code || row.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 50),
    name: row.name,
    value: row.value,
    numericValue: numeric,
    unit: row.unit || null,
    refLow: low,
    refHigh: high,
    flag: computePatientLabFlag(numeric, low, high),
  };
}
