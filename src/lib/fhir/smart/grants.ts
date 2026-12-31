import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { SmartClient } from "./config";

export const CODE_TTL_SECONDS = 120;
export const TOKEN_TTL_SECONDS = 60 * 60;

const sha256 = (value: string) => createHash("sha256").update(value);
const hashSecret = (value: string) => sha256(value).digest("hex");
const newSecret = () => randomBytes(32).toString("base64url");
export const pkceChallenge = (verifier: string) => sha256(verifier).digest("base64url");

export async function createAuthorizationCode(input: {
  patientId: string; client: SmartClient; scopes: string[]; redirectUri: string; codeChallenge: string;
}): Promise<{ code: string; grantId: string }> {
  const code = newSecret();
  const grant = await prisma.fhirGrant.create({
    data: {
      patientId: input.patientId,
      clientId: input.client.id,
      clientName: input.client.name,
      scopes: input.scopes,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      codeHash: hashSecret(code),
      codeExpiresAt: new Date(Date.now() + CODE_TTL_SECONDS * 1000),
    },
  });
  return { code, grantId: grant.id };
}

export function clientSecretMatches(client: SmartClient, secret: string | undefined): boolean {
  if (!client.secretSha256) return true;
  if (!secret) return false;
  return timingSafeEqual(Buffer.from(hashSecret(secret), "hex"), Buffer.from(client.secretSha256, "hex"));
}

/** Swap a one-time code for an access token. Returns null for anything that does not check out. */
export async function exchangeCode(input: { client: SmartClient; code: string; redirectUri: string; verifier: string }) {
  const codeHash = hashSecret(input.code);
  const grant = await prisma.fhirGrant.findUnique({ where: { codeHash } });
  if (!grant || grant.clientId !== input.client.id || grant.redirectUri !== input.redirectUri) return null;

  // A code offered twice may have been stolen, so the whole grant is withdrawn.
  if (grant.codeUsedAt) {
    await revokeGrant(grant.id, grant.patientId);
    return null;
  }
  if (grant.revokedAt || grant.codeExpiresAt <= new Date() || pkceChallenge(input.verifier) !== grant.codeChallenge) return null;

  const token = newSecret();
  const claimed = await prisma.fhirGrant.updateMany({
    where: { id: grant.id, codeUsedAt: null, revokedAt: null },
    data: { codeUsedAt: new Date(), tokenHash: hashSecret(token), expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000) },
  });
  return claimed.count === 1 ? { token, patientId: grant.patientId, scopes: grant.scopes } : null;
}

export async function findTokenGrant(token: string) {
  return prisma.fhirGrant.findFirst({
    where: {
      tokenHash: hashSecret(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
      patient: { deletedAt: null, user: { status: "ACTIVE" } },
    },
    select: { id: true, patientId: true, clientId: true, scopes: true },
  });
}

export async function revokeGrant(id: string, patientId: string): Promise<boolean> {
  const { count } = await prisma.fhirGrant.updateMany({ where: { id, patientId, revokedAt: null }, data: { revokedAt: new Date() } });
  return count === 1;
}
