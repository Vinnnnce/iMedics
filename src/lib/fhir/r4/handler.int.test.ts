import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAuthorizationCode, exchangeCode, pkceChallenge, revokeGrant } from "../smart/grants";
import { grantedScopes } from "../smart/scopes";
import { handleFhirRead } from "./handler";

const run = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const client = { id: "demo", name: "Demo", redirectUris: ["https://app.example/cb"] };
const verifier = "v".repeat(43);
const redirectUri = client.redirectUris[0];

run("FHIR access (database)", () => {
  const stamp = Date.now();
  let userId: string;
  let patientId: string;
  let otherPatientId: string;

  const makePatient = async (suffix: string) => {
    const user = await prisma.user.create({ data: { clerkId: `fhir-${stamp}-${suffix}`, email: `fhir-${stamp}-${suffix}@test.local`, name: "Test Person", role: "PATIENT", status: "ACTIVE" } });
    const patient = await prisma.patient.create({
      data: { userId: user.id, caseNumber: `F-${stamp}-${suffix}`, firstName: "Ada", lastName: suffix, gender: "FEMALE", dateOfBirth: new Date("1990-01-02"), phone: "0800" },
    });
    return { userId: user.id, patientId: patient.id };
  };

  const approve = async (scope: string, groups: Parameters<typeof grantedScopes>[1]) => {
    const { code, grantId } = await createAuthorizationCode({ patientId, client, scopes: grantedScopes(scope, groups), redirectUri, codeChallenge: pkceChallenge(verifier) });
    return { code, grantId };
  };
  const exchange = (code: string, over: Partial<{ verifier: string }> = {}) => exchangeCode({ client, code, redirectUri, verifier, ...over });
  const get = async (path: string, token?: string) => {
    const url = new URL(`https://x/api/fhir/r4/${path}`);
    const res = await handleFhirRead(new NextRequest(url, token ? { headers: { authorization: `Bearer ${token}` } } : undefined), url.pathname.replace("/api/fhir/r4/", "").split("/"));
    return { status: res.status, body: await res.json() };
  };

  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_FEATURE_FHIR_API", "true");
    ({ userId, patientId } = await makePatient("one"));
    ({ patientId: otherPatientId } = await makePatient("two"));
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });

  it("serves discovery publicly but no records", async () => {
    expect((await get("metadata")).body.fhirVersion).toBe("4.0.1");
    expect((await get("Patient")).status).toBe(401);
  });

  it("requires the right verifier", async () => {
    const { code } = await approve("patient/*.rs", ["profile"]);
    expect(await exchange(code, { verifier: "w".repeat(43) })).toBeNull();
  });

  it("limits a token to its patient and approved types", async () => {
    const { code } = await approve("patient/*.rs", ["profile"]);
    const token = (await exchange(code))!.token;
    const found = await get("Patient", token);
    expect(found.body.total).toBe(1);
    expect(found.body.entry[0].resource.id).toBe(patientId);
    expect((await get(`Patient/${patientId}`, token)).status).toBe(200);
    expect((await get(`Patient/${otherPatientId}`, token)).status).toBe(404);
    expect((await get(`Patient?patient=${otherPatientId}`, token)).status).toBe(403);
    expect((await get(`Patient/${otherPatientId}/$everything`, token)).status).toBe(403);
    expect((await get("Observation", token)).status).toBe(403);
  });

  it("returns the whole approved record", async () => {
    await prisma.medicalHistory.create({ data: { patientId, allergies: ["Penicillin"], pastHistory: [{ diagnosis: "Asthma" }] } });
    const { code } = await approve("patient/*.rs", ["profile", "visits", "conditions", "results", "medicines"]);
    const token = (await exchange(code))!.token;
    const all = await get(`Patient/${patientId}/$everything`, token);
    expect(all.status).toBe(200);
    expect(all.body.entry.map((e: { resource: { id: string } }) => e.resource.id)).toContain(patientId);
    const allergies = await get("AllergyIntolerance", token);
    expect(allergies.body.total).toBe(1);
    expect(allergies.body.entry[0].resource.verificationStatus.coding[0].code).toBe("unconfirmed");
    expect((await get(`Condition/${(await get("Condition", token)).body.entry[0].resource.id}`, token)).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { patientId, action: "FHIR_RECORD_READ" } })).toBeGreaterThan(0);
  });

  it("revokes everything when a code is replayed", async () => {
    const { code } = await approve("patient/*.rs", ["profile"]);
    const token = (await exchange(code))!.token;
    expect(await exchange(code)).toBeNull();
    expect((await get("Patient", token)).status).toBe(401);
  });

  it("stops working when the patient removes access or the account is suspended", async () => {
    const first = await approve("patient/*.rs", ["profile"]);
    const token = (await exchange(first.code))!.token;
    expect(await revokeGrant(first.grantId, otherPatientId)).toBe(false);
    expect(await revokeGrant(first.grantId, patientId)).toBe(true);
    expect((await get("Patient", token)).status).toBe(401);

    const second = await approve("patient/*.rs", ["profile"]);
    const next = (await exchange(second.code))!.token;
    await prisma.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
    expect((await get("Patient", next)).status).toBe(401);
  });
});
