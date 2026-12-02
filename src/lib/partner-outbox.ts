import { prisma } from "./prisma";
import { connectionAllows, nextDeliveryState, signWebhook, webhookUrlProblem, type SharingScope } from "./partners";
import { openSecret } from "./secret-box";

/**
 * Queue a message for a partner. Refuses unless the connection is ACTIVE and the scope granted, so no caller can
 * route data to a partner that was suspended, revoked or never authorised. Idempotent on (connection, key).
 */
export async function enqueuePartnerMessage(input: {
  hospitalId: string; partnerId: string; scope: SharingScope; eventType: string; idempotencyKey: string;
  subjectType?: string; subjectId?: string; payload: Record<string, unknown>;
}) {
  const connection = await prisma.providerConnection.findUnique({ where: { hospitalId_partnerId: { hospitalId: input.hospitalId, partnerId: input.partnerId } } });
  if (!connectionAllows(connection, input.scope)) return { queued: false as const, reason: "CONNECTION_NOT_AUTHORISED" as const };
  const row = await prisma.providerMessage.upsert({
    where: { connectionId_direction_idempotencyKey: { connectionId: connection!.id, direction: "OUT", idempotencyKey: input.idempotencyKey } },
    update: {},
    create: {
      connectionId: connection!.id, direction: "OUT", eventType: input.eventType, subjectType: input.subjectType ?? null, subjectId: input.subjectId ?? null,
      payload: input.payload as never, idempotencyKey: input.idempotencyKey, status: "PENDING", nextAttemptAt: new Date(),
    },
  });
  return { queued: true as const, messageId: row.id };
}

/** Deliver due outbound messages. Failures back off and eventually dead-letter; nothing is lost or silently dropped. */
export async function processPartnerOutbox(now: Date = new Date(), limit = 25) {
  const due = await prisma.providerMessage.findMany({
    where: { direction: "OUT", status: "PENDING", nextAttemptAt: { lte: now } }, orderBy: { nextAttemptAt: "asc" }, take: limit,
    include: { connection: true },
  });
  let delivered = 0, retried = 0, deadLettered = 0, skipped = 0;
  for (const msg of due) {
    const c = msg.connection;
    // A suspended/revoked connection must not receive data already queued.
    if (c.status !== "ACTIVE" || c.integrationMode !== "WEBHOOK" || !c.webhookUrl || !c.webhookSecretEnc || webhookUrlProblem(c.webhookUrl)) {
      await prisma.providerMessage.update({ where: { id: msg.id }, data: { status: c.status === "ACTIVE" && c.integrationMode === "MANUAL" ? "PENDING" : "DEAD_LETTER", nextAttemptAt: null, lastError: "Connection not deliverable" } });
      skipped += 1; continue;
    }
    const body = JSON.stringify({ id: msg.id, event: msg.eventType, subject: { type: msg.subjectType, id: msg.subjectId }, data: msg.payload, createdAt: msg.createdAt });
    const timestamp = Math.floor(now.getTime() / 1000);
    try {
      const res = await fetch(c.webhookUrl, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
        headers: { "Content-Type": "application/json", "X-Medic1905-Timestamp": String(timestamp), "X-Medic1905-Signature": signWebhook(openSecret(c.webhookSecretEnc), timestamp, body), "Idempotency-Key": msg.idempotencyKey },
        body,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await prisma.providerMessage.update({ where: { id: msg.id }, data: { status: "DELIVERED", attempts: msg.attempts + 1, acknowledgedAt: new Date(), nextAttemptAt: null, lastError: null } });
      delivered += 1;
    } catch (error) {
      const next = nextDeliveryState(msg.attempts, now);
      await prisma.providerMessage.update({ where: { id: msg.id }, data: { status: next.status, attempts: msg.attempts + 1, nextAttemptAt: next.nextAttemptAt, lastError: String((error as Error).message).slice(0, 300) } });
      if (next.status === "DEAD_LETTER") deadLettered += 1; else retried += 1;
    }
  }
  return { delivered, retried, deadLettered, skipped };
}
