import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { openSecret, sealSecret } from "./secret-box";

describe("secret box", () => {
  const original = process.env.SECRETS_ENCRYPTION_KEY;
  beforeEach(() => { process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64"); });
  afterEach(() => { process.env.SECRETS_ENCRYPTION_KEY = original; });
  it("round-trips and never stores the plaintext", () => {
    const sealed = sealSecret("whsec_abc123");
    expect(sealed).not.toContain("whsec_abc123");
    expect(openSecret(sealed)).toBe("whsec_abc123");
  });
  it("uses a fresh IV each time and rejects tampering or a wrong key", () => {
    expect(sealSecret("x")).not.toBe(sealSecret("x"));
    const parts = sealSecret("x").split("."); parts[3] = Buffer.from("zz").toString("base64url");
    expect(() => openSecret(parts.join("."))).toThrow();
    const sealed = sealSecret("x");
    process.env.SECRETS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    expect(() => openSecret(sealed)).toThrow();
  });
  it("refuses to run without a valid key", () => {
    process.env.SECRETS_ENCRYPTION_KEY = "short";
    expect(() => sealSecret("x")).toThrow(/32 bytes/);
  });
});
