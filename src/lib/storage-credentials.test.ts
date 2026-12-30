import { describe, expect, it } from "vitest";
import { storageCredentials } from "./storage-credentials";

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;
const keys = { S3_ACCESS_KEY_ID: "id", S3_SECRET_ACCESS_KEY: "secret" };

describe("storageCredentials", () => {
  it("prefers the OIDC role on AWS", () => {
    expect(storageCredentials(undefined, env({ ...keys, AWS_ROLE_ARN: "arn:aws:iam::1:role/r" }))).toBeTypeOf("function");
  });

  it("uses static keys without a role, or for other S3-compatible services", () => {
    const expected = { accessKeyId: "id", secretAccessKey: "secret" };
    expect(storageCredentials(undefined, env(keys))).toEqual(expected);
    expect(storageCredentials("https://account.r2.example.com", env({ ...keys, AWS_ROLE_ARN: "arn" }))).toEqual(expected);
  });

  it("returns null when nothing is configured", () => {
    expect(storageCredentials(undefined, env({ S3_ACCESS_KEY_ID: "id" }))).toBeNull();
  });
});
