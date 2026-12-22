import { z } from "zod";

function validPhotoUrl(value: string) {
  if (!value) return true;
  if (value.startsWith("/")) return !value.startsWith("//") && !/[\u0000-\u0020\u007f\\]/.test(value);
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

const memberSchema = z.object({
  name: z.string().trim().min(1).max(120),
  role: z.string().trim().max(120),
  biography: z.string().trim().max(1000),
  photoUrl: z.string().trim().max(1000).refine(validPhotoUrl),
});

export type TeamMember = z.infer<typeof memberSchema>;

export function parseTeamMembers(value: string): TeamMember[] {
  return z.array(memberSchema).parse(JSON.parse(value));
}
