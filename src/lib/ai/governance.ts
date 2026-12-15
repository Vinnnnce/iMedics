import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AiDisabledError, type AiDenyReason } from "./errors";

/**
 * AI governance policy (blueprint §9).
 *
 *  - AI is OFF until a Super Admin enables it (`enabled: false` is the default and also the result of
 *    a missing, malformed or unreadable policy: the safe direction is always "off").
 *  - Every feature, organisation and model version can be switched off immediately and independently.
 *  - Switching off wins over switching on.
 *
 * The policy lives in `platform_settings` under {@link AI_POLICY_KEY}, a protected key, so changes are
 * restricted to the Super Admin and audited with before/after values by the settings route.
 */
export const AI_POLICY_KEY = "ai.governance";

const policySchema = z.object({
  enabled: z.boolean().default(false),
  /** Feature-level overrides. A feature set to `false` is off even when AI is enabled. */
  features: z.record(z.string(), z.boolean()).default({}),
  disabledFacilities: z.array(z.string()).default([]),
  disabledModels: z.array(z.string()).default([]),
});

export type AiPolicy = z.infer<typeof policySchema>;

export const DEFAULT_AI_POLICY: AiPolicy = { enabled: false, features: {}, disabledFacilities: [], disabledModels: [] };

export function parseAiPolicy(raw: unknown): AiPolicy {
  const parsed = policySchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_AI_POLICY;
}

export interface AiRequestContext {
  feature: string;
  facilityId?: string | null;
  model?: string | null;
}

export type AiDecision = { allowed: true } | { allowed: false; reason: AiDenyReason };

/** Pure decision function: deterministic and unit-testable. */
export function evaluateAiPolicy(policy: AiPolicy, ctx: AiRequestContext): AiDecision {
  if (!policy.enabled) return { allowed: false, reason: "NOT_ENABLED" };
  if (policy.features[ctx.feature] === false) return { allowed: false, reason: "FEATURE_DISABLED" };
  if (ctx.facilityId && policy.disabledFacilities.includes(ctx.facilityId)) return { allowed: false, reason: "FACILITY_DISABLED" };
  if (ctx.model && policy.disabledModels.includes(ctx.model)) return { allowed: false, reason: "MODEL_DISABLED" };
  return { allowed: true };
}

export async function loadAiPolicy(): Promise<AiPolicy> {
  try {
    const row = await prisma.platformSetting.findUnique({ where: { key: AI_POLICY_KEY }, select: { value: true } });
    return parseAiPolicy(row?.value);
  } catch (error) {
    // Fail closed: if the policy cannot be read, no identifiable data is sent to an AI provider.
    console.error("AI policy could not be read; treating AI as disabled:", error);
    return DEFAULT_AI_POLICY;
  }
}

/** Throws {@link AiDisabledError} unless policy permits this call. Called before any data leaves the platform. */
export async function assertAiAllowed(ctx: AiRequestContext): Promise<void> {
  const decision = evaluateAiPolicy(await loadAiPolicy(), ctx);
  if (!decision.allowed) throw new AiDisabledError(decision.reason);
}
