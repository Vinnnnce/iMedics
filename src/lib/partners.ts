/**
 * Partner organisations and provider connections.
 *
 * A partner is an external pharmacy, laboratory or diagnostic centre. It is never silently turned into a hospital-owned
 * department: the relationship type says what it is. Data leaves the hospital only through an ACTIVE connection and only
 * for the scopes both sides configured; everything else is refused here, server-side.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const PARTNER_KINDS = ["PHARMACY", "LABORATORY", "DIAGNOSTIC", "OTHER"] as const;
export type PartnerKind = (typeof PARTNER_KINDS)[number];
export const RELATIONSHIPS = ["OWNED_DEPARTMENT", "BRANCH", "SUBSIDIARY", "CONTRACTED_PROVIDER", "REFERRAL_PARTNER", "OTHER"] as const;

export const CONNECTION_STATUSES = ["INVITED", "ACCEPTED", "ACTIVE", "SUSPENDED", "REVOKED", "DECLINED", "EXPIRED"] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];
const TERMINAL: readonly ConnectionStatus[] = ["REVOKED", "DECLINED", "EXPIRED"];
const MOVES: Record<ConnectionStatus, readonly ConnectionStatus[]> = {
  INVITED: ["ACCEPTED", "DECLINED", "EXPIRED", "REVOKED"],
  ACCEPTED: ["ACTIVE", "REVOKED"],
  ACTIVE: ["SUSPENDED", "REVOKED"],
  SUSPENDED: ["ACTIVE", "REVOKED"],
  REVOKED: [], DECLINED: [], EXPIRED: [],
};
export const canMoveConnection = (from: ConnectionStatus, to: ConnectionStatus) => MOVES[from]?.includes(to) ?? false;
export const isTerminal = (s: ConnectionStatus) => TERMINAL.includes(s);

/** What may be exchanged. Each is an independent, explicit grant; the default is nothing. */
export const SHARING_SCOPES = ["ORDERS", "RESULTS", "PRESCRIPTIONS", "INVOICES", "STATUS_UPDATES", "PATIENT_DEMOGRAPHICS", "IMAGING_STUDIES"] as const;
export type SharingScope = (typeof SHARING_SCOPES)[number];
export type Scopes = Partial<Record<SharingScope, boolean>>;

export function normaliseScopes(input: unknown): Scopes {
  const out: Scopes = {};
  if (input && typeof input === "object") for (const key of SHARING_SCOPES) if ((input as Record<string, unknown>)[key] === true) out[key] = true;
  return out;
}

/** The single authorisation check for routing anything to a partner. Fails closed. */
export function connectionAllows(connection: { status: string; scopes: unknown } | null | undefined, scope: SharingScope): boolean {
  if (!connection || connection.status !== "ACTIVE") return false;
  return normaliseScopes(connection.scopes)[scope] === true;
}

/** Minimum necessary: a partner receives the fields its scopes cover and nothing more. */
export function redactForPartner<T extends Record<string, unknown>>(payload: T, scopes: Scopes, fieldScopes: Record<string, SharingScope>): Partial<T> {
  const out: Partial<T> = {};
  for (const [field, value] of Object.entries(payload)) {
    const need = fieldScopes[field];
    if (!need || scopes[need]) (out as Record<string, unknown>)[field] = value;
  }
  return out;
}

// ── invitation tokens (only the hash is stored) ─────────────────────────────────────────────
export const INVITE_TTL_DAYS = 14;
export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export function inviteUsable(c: { status: string; inviteExpiresAt: Date | null }, now: Date): "OK" | "EXPIRED" | "USED" {
  if (c.status !== "INVITED") return "USED";
  return c.inviteExpiresAt && c.inviteExpiresAt <= now ? "EXPIRED" : "OK";
}

// ── outbound messages: signing, retry, dead-letter ──────────────────────────────────────────
export const MAX_DELIVERY_ATTEMPTS = 8;
/** Exponential backoff with a cap: 30s, 1m, 2m, … max 1h. */
export function backoffMs(attempt: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attempt - 1), 3_600_000);
}
export function nextDeliveryState(attemptsSoFar: number, now: Date): { status: "PENDING" | "DEAD_LETTER"; nextAttemptAt: Date | null } {
  const attempts = attemptsSoFar + 1;
  return attempts >= MAX_DELIVERY_ATTEMPTS ? { status: "DEAD_LETTER", nextAttemptAt: null } : { status: "PENDING", nextAttemptAt: new Date(now.getTime() + backoffMs(attempts)) };
}
export function signWebhook(secret: string, timestamp: number, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}
export function verifyWebhookSignature(secret: string, timestamp: number, body: string, signature: string, now: Date, toleranceSeconds = 300): boolean {
  if (Math.abs(now.getTime() / 1000 - timestamp) > toleranceSeconds) return false;
  const expected = Buffer.from(signWebhook(secret, timestamp, body));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** A webhook URL must be public https. Blocks loopback/private/link-local targets (SSRF) before any request is made. */
export function webhookUrlProblem(raw: string): string | null {
  let url: URL;
  try { url = new URL(raw); } catch { return "Webhook URL is not valid"; }
  if (url.protocol !== "https:") return "Webhook URL must use https";
  if (url.username || url.password) return "Webhook URL must not embed credentials";
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !host.includes(":")) return "Webhook host is not public";
  if (/^\[?(::1|fc|fd|fe80)/i.test(host)) return "Webhook host is not public";
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224) return "Webhook host is not public";
  }
  return null;
}
