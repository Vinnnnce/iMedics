/** Study registration and access against PostgreSQL. Object storage is faked. */
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const files = new Map<string, Uint8Array>();
vi.mock("@/lib/storage", () => ({
  inspectObject: async (key: string) => ({ sizeBytes: files.get(key)!.length, head: new Uint8Array(), etag: "e" }),
  readObjectStart: async (key: string) => files.get(key)!,
  copyObject: async () => {},
  deleteObject: async () => {},
}));

/** A minimal explicit-VR little-endian Part-10 header. */
function dicom(study: string, sop: string, name: string): Uint8Array {
  const element = (group: number, elem: number, vr: string, value: string) => {
    const text = value.length % 2 ? `${value}\0` : value;
    const header = Buffer.alloc(8);
    header.writeUInt16LE(group, 0);
    header.writeUInt16LE(elem, 2);
    header.write(vr, 4);
    header.writeUInt16LE(text.length, 6);
    return Buffer.concat([header, Buffer.from(text)]);
  };
  return Buffer.concat([
    Buffer.alloc(128), Buffer.from("DICM"),
    element(0x0008, 0x0018, "UI", sop), element(0x0008, 0x0060, "CS", "CR"), element(0x0010, 0x0010, "PN", name),
    element(0x0020, 0x000d, "UI", study), element(0x0020, 0x000e, "UI", `${study}.1`),
  ]);
}

describe.skipIf(!url)("patient studies", () => {
  let patientId: string;
  let owner: { id: string; role: "PATIENT" };
  let stranger: { id: string; role: "PATIENT" };

  beforeAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    const make = async (last: string) => {
      const tag = randomUUID().slice(0, 8);
      const user = await prisma.user.create({ data: { clerkId: `s-${tag}`, email: `s-${tag}@example.test`, name: last, role: "PATIENT" } });
      const patient = await prisma.patient.create({ data: { userId: user.id, firstName: "Ada", lastName: last, caseNumber: `S-${tag}`, gender: "FEMALE", dateOfBirth: new Date("1990-01-01") } });
      return { user: user as never as { id: string; role: "PATIENT" }, patientId: patient.id };
    };
    ({ user: owner, patientId } = await make("Obi"));
    ({ user: stranger } = await make("Eze"));
  });

  const put = (name: string, bytes: Uint8Array) => {
    const key = `patient-imaging-staging/${patientId}/${name}`;
    files.set(key, bytes);
    return key;
  };

  it("registers one study, flags a name mismatch and hides it from others", async () => {
    const { registerStudy, getStudy } = await import("./patient-studies");
    const uid = `1.2.${Date.now()}`;
    const study = await registerStudy(owner as never, patientId, "Chest", [put("a", dicom(uid, `${uid}.1`, "Someone^Else")), put("b", dicom(uid, `${uid}.2`, "Someone^Else"))]);
    expect(study.warnings.join(" ")).toMatch(/does not match/);
    expect((await getStudy(owner as never, study.id)).images).toHaveLength(2);
    await expect(getStudy(stranger as never, study.id)).rejects.toThrow(/not found/i);
    await expect(registerStudy(owner as never, patientId, "Again", [put("c", dicom(uid, `${uid}.1`, "Obi^Ada"))])).rejects.toThrow(/already been uploaded/);
  });

  it("rejects mixed studies, foreign keys and non-DICOM files", async () => {
    const { registerStudy } = await import("./patient-studies");
    await expect(registerStudy(owner as never, patientId, "Mixed", [put("d", dicom("1.9.1", "1.9.1.1", "Obi^Ada")), put("e", dicom("1.9.2", "1.9.2.1", "Obi^Ada"))])).rejects.toThrow(/different studies/);
    await expect(registerStudy(owner as never, patientId, "Other", ["patient-imaging-staging/someone-else/x"])).rejects.toThrow(/Invalid upload key/);
    await expect(registerStudy(owner as never, patientId, "Photo", [put("f", new Uint8Array(400))])).rejects.toThrow(/not a usable DICOM/);
  });
});
