import { describe, expect, it } from "vitest";
import { bearerFor, parseQidoStudies, qidoStudyQuery, urlProblem } from "./dicomweb";

describe("dicomweb", () => {
  it("builds an encoded, bounded QIDO query", () => {
    const url = new URL(qidoStudyQuery("https://pacs.example.com/dicom-web/", { patientId: "P 1&x=y", modality: "CT", limit: 9999 }));
    expect(url.pathname).toBe("/dicom-web/studies");
    expect(url.searchParams.get("PatientID")).toBe("P 1&x=y");
    expect(url.searchParams.get("limit")).toBe("200");
  });
  it("parses DICOM-JSON and drops entries without a valid study UID", () => {
    const list = parseQidoStudies([
      { "0020000D": { vr: "UI", Value: ["1.2.3"] }, "00100010": { vr: "PN", Value: [{ Alphabetic: "DOE^JANE" }] }, "00080061": { vr: "CS", Value: ["CT"] } },
      { "00100020": { vr: "LO", Value: ["no-uid"] } },
      { "0020000D": { vr: "UI", Value: ["not a uid; drop table"] } },
    ]);
    expect(list).toEqual([{ studyInstanceUid: "1.2.3", patientId: null, patientName: "DOE^JANE", accession: null, modality: "CT", studyDate: null, description: null }]);
    expect(parseQidoStudies({ nope: true })).toEqual([]);
  });
  it("refuses private PACS addresses and reads credentials only from named env vars", () => {
    expect(urlProblem("https://10.1.1.1/dicom-web")).not.toBeNull();
    expect(urlProblem("https://pacs.example.com/dicom-web")).toBeNull();
    process.env.PACS_TEST_TOKEN = "abc";
    expect(bearerFor("PACS_TEST_TOKEN")).toEqual({ Authorization: "Bearer abc" });
    expect(bearerFor(null)).toEqual({});
    expect(() => bearerFor("lowercase; rm")).toThrow();
  });
});
