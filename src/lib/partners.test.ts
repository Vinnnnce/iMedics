import { describe, expect, it } from "vitest";
import {
  backoffMs, canMoveConnection, connectionAllows, hashToken, inviteUsable, MAX_DELIVERY_ATTEMPTS, newInviteToken, nextDeliveryState,
  normaliseScopes, redactForPartner, signWebhook, verifyWebhookSignature, webhookUrlProblem,
} from "./partners";

describe("connection state machine", () => {
  it("follows invitation → accepted → active, with suspend/resume and revoke", () => {
    expect(canMoveConnection("INVITED", "ACCEPTED")).toBe(true);
    expect(canMoveConnection("ACCEPTED", "ACTIVE")).toBe(true);
    expect(canMoveConnection("ACTIVE", "SUSPENDED")).toBe(true);
    expect(canMoveConnection("SUSPENDED", "ACTIVE")).toBe(true);
    expect(canMoveConnection("ACTIVE", "REVOKED")).toBe(true);
  });
  it("cannot skip acceptance or reopen a terminal connection", () => {
    expect(canMoveConnection("INVITED", "ACTIVE")).toBe(false);
    for (const s of ["REVOKED", "DECLINED", "EXPIRED"] as const) expect(canMoveConnection(s, "ACTIVE")).toBe(false);
  });
});

describe("scoped data sharing", () => {
  it("fails closed unless the connection is ACTIVE and the scope is explicitly granted", () => {
    const scopes = { ORDERS: true, RESULTS: true, INVOICES: false, bogus: true };
    expect(connectionAllows({ status: "ACTIVE", scopes }, "ORDERS")).toBe(true);
    expect(connectionAllows({ status: "ACTIVE", scopes }, "INVOICES")).toBe(false);
    expect(connectionAllows({ status: "ACTIVE", scopes }, "PRESCRIPTIONS")).toBe(false);
    for (const status of ["INVITED", "ACCEPTED", "SUSPENDED", "REVOKED"]) expect(connectionAllows({ status, scopes }, "ORDERS")).toBe(false);
    expect(connectionAllows(null, "ORDERS")).toBe(false);
    expect(normaliseScopes({ ORDERS: "yes", RESULTS: true })).toEqual({ RESULTS: true });
  });
  it("sends only the fields a scope covers", () => {
    const fieldScopes = { dob: "PATIENT_DEMOGRAPHICS", tests: "ORDERS", invoice: "INVOICES" } as const;
    expect(redactForPartner({ orderId: "1", dob: "x", tests: ["a"], invoice: 5 }, { ORDERS: true }, fieldScopes)).toEqual({ orderId: "1", tests: ["a"] });
  });
});

describe("invitation tokens", () => {
  it("stores only a hash and rejects expired or used invitations", () => {
    const { token, hash } = newInviteToken();
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(hash).toBe(hashToken(token));
    expect(hash).not.toContain(token);
    const now = new Date("2026-11-30");
    expect(inviteUsable({ status: "INVITED", inviteExpiresAt: new Date("2026-12-10") }, now)).toBe("OK");
    expect(inviteUsable({ status: "INVITED", inviteExpiresAt: new Date("2026-11-01") }, now)).toBe("EXPIRED");
    expect(inviteUsable({ status: "ACCEPTED", inviteExpiresAt: null }, now)).toBe("USED");
  });
});

describe("delivery, signing and SSRF guard", () => {
  it("backs off exponentially, caps, then dead-letters", () => {
    expect([1, 2, 3].map(backoffMs)).toEqual([30_000, 60_000, 120_000]);
    expect(backoffMs(20)).toBe(3_600_000);
    const now = new Date("2026-11-30T00:00:00Z");
    expect(nextDeliveryState(0, now).status).toBe("PENDING");
    expect(nextDeliveryState(MAX_DELIVERY_ATTEMPTS - 1, now)).toEqual({ status: "DEAD_LETTER", nextAttemptAt: null });
  });
  it("signs payloads and rejects tampering and replays", () => {
    const now = new Date("2026-11-30T12:00:00Z"); const ts = Math.floor(now.getTime() / 1000);
    const sig = signWebhook("s3cret", ts, '{"a":1}');
    expect(verifyWebhookSignature("s3cret", ts, '{"a":1}', sig, now)).toBe(true);
    expect(verifyWebhookSignature("s3cret", ts, '{"a":2}', sig, now)).toBe(false);
    expect(verifyWebhookSignature("other", ts, '{"a":1}', sig, now)).toBe(false);
    expect(verifyWebhookSignature("s3cret", ts - 3600, '{"a":1}', signWebhook("s3cret", ts - 3600, '{"a":1}'), now)).toBe(false);
  });
  it("accepts only public https webhook targets", () => {
    expect(webhookUrlProblem("https://lab.example.com/hook")).toBeNull();
    for (const bad of ["http://lab.example.com", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://169.254.169.254/latest", "https://192.168.1.1", "https://intranet/x", "https://u:p@lab.example.com", "not a url", "https://[::1]/x"]) {
      expect(webhookUrlProblem(bad), bad).not.toBeNull();
    }
  });
});
