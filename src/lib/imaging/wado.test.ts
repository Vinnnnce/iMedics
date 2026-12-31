import { describe, expect, it, vi, afterEach } from "vitest";
import { dicomPart, listInstances, MAX_IMPORT_INSTANCES, PacsError, parseInstanceRefs, retrieveInstance } from "./wado";

const endpoint = { qidoBaseUrl: "https://pacs.example.org/dicom-web/", wadoBaseUrl: "https://pacs.example.org/dicom-web", authSecretRef: null };
const instance = (series: string, sop: string) => ({ "0020000E": { Value: [series] }, "00080018": { Value: [sop] } });
const image = Buffer.from("DICM\r\n--not-the-boundary\r\nbytes");
const multipart = Buffer.concat([Buffer.from('--b1\r\nContent-Type: application/dicom\r\n\r\n'), image, Buffer.from("\r\n--b1--\r\n")]);
afterEach(() => vi.unstubAllGlobals());

describe("WADO-RS", () => {
  it("extracts the image bytes unchanged from a multipart reply", () => {
    expect(dicomPart(multipart, 'multipart/related; type="application/dicom"; boundary=b1')).toEqual(image);
    expect(dicomPart(image, "application/dicom")).toBe(image);
  });

  it("rejects a truncated or boundary-less reply", () => {
    expect(() => dicomPart(multipart.subarray(0, 60), "multipart/related; boundary=b1")).toThrow(PacsError);
    expect(() => dicomPart(multipart, "multipart/related")).toThrow(PacsError);
  });

  it("drops identifiers that could change the request path", () => {
    expect(parseInstanceRefs([instance("1.2", "1.3"), instance("../x", "1.4")])).toEqual([{ seriesUid: "1.2", sopUid: "1.3" }]);
  });

  it("refuses an oversized study instead of importing part of it", async () => {
    const many = Array.from({ length: MAX_IMPORT_INSTANCES + 1 }, (_, i) => instance("1.2", `1.${i + 1}`));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(many)));
    await expect(listInstances(endpoint, "1.2.3")).rejects.toThrow("cannot be imported");
  });

  it("retrieves one instance by its full path", async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array(multipart), { headers: { "content-type": "multipart/related; boundary=b1" } }));
    vi.stubGlobal("fetch", fetch);
    expect(await retrieveInstance(endpoint, "1.2.3", { seriesUid: "1.4", sopUid: "1.5" })).toEqual(image);
    expect(fetch).toHaveBeenCalledWith("https://pacs.example.org/dicom-web/studies/1.2.3/series/1.4/instances/1.5", expect.objectContaining({ redirect: "manual" }));
  });

  it("does not follow a redirect", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 302 })));
    await expect(listInstances(endpoint, "1.2.3")).rejects.toThrow("returned 302");
  });
});
