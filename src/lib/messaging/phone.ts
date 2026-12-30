import { z } from "zod";

/** E.164. Local Nigerian numbers (0803…) are converted to +234. */
export const phoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s()-]/g, "").replace(/^0(?=[789]\d{9}$)/, "+234"))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, "Enter a valid phone number"));

export const codeSchema = z.string().regex(/^\d{4,8}$/, "Enter the code from your message");
