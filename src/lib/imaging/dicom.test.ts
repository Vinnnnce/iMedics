import { describe, expect, it } from "vitest";
import { DicomError, frameSamples, parseDicom } from "./dicom";
import { autoWindow, measureDistance, windowLevelToGrey } from "./render";

// ── tiny DICOM writer for tests ──
const enc = new TextEncoder();
const pad = (s: string, odd = " ") => (s.length % 2 ? s + odd : s);
function el(group: number, elem: number, vr: string, value: Uint8Array | string | number, explicit = true): number[] {
  let data: number[];
  if (typeof value === "number") data = vr === "US" ? [value & 255, value >> 8] : [...enc.encode(String(value))];
  else if (typeof value === "string") data = [...enc.encode(vr === "UI" ? pad(value, "\0") : pad(value))];
  else data = [...value];
  const head = [group & 255, group >> 8, elem & 255, elem >> 8];
  if (!explicit) return [...head, ...u32(data.length), ...data];
  const long = ["OB", "OW", "SQ", "UT", "UN"].includes(vr);
  return long ? [...head, ...enc.encode(vr), 0, 0, ...u32(data.length), ...data] : [...head, ...enc.encode(vr), data.length & 255, data.length >> 8, ...data];
}
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
function build(opts: { ts?: string; rows?: number; cols?: number; pixels?: number[]; frames?: number; extra?: number[]; patient?: string } = {}): Uint8Array {
  const ts = opts.ts ?? "1.2.840.10008.1.2.1";
  const explicit = ts !== "1.2.840.10008.1.2";
  const rows = opts.rows ?? 2, cols = opts.cols ?? 2;
  const px = opts.pixels ?? [0, 100, 200, 300];
  const pixelBytes = new Uint8Array(new Uint16Array(px).buffer);
  const meta = el(2, 0x10, "UI", ts);
  const body = [
    ...el(8, 0x18, "UI", "1.2.3.4.1", explicit), ...el(8, 0x20, "DA", "20261130", explicit), ...el(8, 0x60, "CS", "CR", explicit),
    ...el(0x10, 0x10, "PN", opts.patient ?? "DOE^JANE", explicit), ...el(0x10, 0x20, "LO", "P-1", explicit),
    ...el(0x20, 0x0d, "UI", "1.2.3.4", explicit), ...el(0x20, 0x0e, "UI", "1.2.3.4.5", explicit), ...el(0x20, 0x13, "IS", "7", explicit),
    ...el(0x28, 0x02, "US", 1, explicit), ...el(0x28, 0x04, "CS", "MONOCHROME2", explicit),
    ...(opts.frames ? el(0x28, 0x08, "IS", String(opts.frames), explicit) : []),
    ...el(0x28, 0x10, "US", rows, explicit), ...el(0x28, 0x11, "US", cols, explicit),
    ...el(0x28, 0x30, "DS", "0.5\\0.25", explicit), ...el(0x28, 0x100, "US", 16, explicit), ...el(0x28, 0x101, "US", 12, explicit), ...el(0x28, 0x103, "US", 0, explicit),
    ...el(0x28, 0x1050, "DS", "150", explicit), ...el(0x28, 0x1051, "DS", "300", explicit),
    ...(opts.extra ?? []), ...el(0x7fe0, 0x10, "OW", pixelBytes, explicit),
  ];
  return new Uint8Array([...new Array(128).fill(0), ...enc.encode("DICM"), ...meta, ...body]);
}

describe("parseDicom", () => {
  it("reads identifiers, demographics and image geometry (explicit VR)", () => {
    const info = parseDicom(build());
    expect(info).toMatchObject({ sopInstanceUid: "1.2.3.4.1", studyInstanceUid: "1.2.3.4", seriesInstanceUid: "1.2.3.4.5", modality: "CR", patientName: "DOE^JANE", patientId: "P-1", rows: 2, columns: 2, instanceNumber: 7, windowCenter: 150, windowWidth: 300, decodable: true });
    expect(info.pixelSpacing).toEqual([0.5, 0.25]);
  });
  it("reads implicit VR little endian files", () => {
    const info = parseDicom(build({ ts: "1.2.840.10008.1.2" }));
    expect(info).toMatchObject({ rows: 2, columns: 2, modality: "CR", decodable: true, studyDate: "20261130" });
  });
  it("skips undefined-length sequences before pixel data", () => {
    const seq = [0x08, 0x00, 0x15, 0x11, ...enc.encode("SQ"), 0, 0, 255, 255, 255, 255, 0xfe, 0xff, 0x00, 0xe0, 255, 255, 255, 255, ...el(8, 0x50, "SH", "X"), 0xfe, 0xff, 0x0d, 0xe0, 0, 0, 0, 0, 0xfe, 0xff, 0xdd, 0xe0, 0, 0, 0, 0];
    const info = parseDicom(build({ extra: seq }));
    expect(info.rows).toBe(2);
    expect(info.pixelDataOffset).not.toBeNull();
  });
  it("flags compressed syntaxes as not decodable without failing the metadata read", () => {
    const info = parseDicom(build({ ts: "1.2.840.10008.1.2.4.50" }));
    expect(info.decodable).toBe(false);
    expect(() => frameSamples(info, build({ ts: "1.2.840.10008.1.2.4.50" }))).toThrow(DicomError);
  });
  it("rejects non-DICOM and files without identifiers", () => {
    expect(() => parseDicom(new Uint8Array(200))).toThrow(/Not a DICOM/);
    const noUid = new Uint8Array([...new Array(128).fill(0), ...enc.encode("DICM"), ...el(2, 0x10, "UI", "1.2.840.10008.1.2.1"), ...el(8, 0x60, "CS", "CR")]);
    expect(() => parseDicom(noUid)).toThrow(/identifiers/);
  });
});

describe("frameSamples and rendering", () => {
  it("returns the original pixel values and never alters the file bytes", () => {
    const file = build(); const before = Array.from(file);
    const info = parseDicom(file);
    expect(Array.from(frameSamples(info, file))).toEqual([0, 100, 200, 300]);
    expect(Array.from(file)).toEqual(before);
  });
  it("rejects a frame beyond the data", () => {
    const file = build(); expect(() => frameSamples(parseDicom(file), file, 1)).toThrow(/out of range/);
  });
  it("applies window/level and inversion", () => {
    const info = parseDicom(build());
    const grey = windowLevelToGrey([0, 150, 300], info, 150, 300);
    expect(grey[0]).toBe(0); expect(grey[2]).toBe(255); expect(grey[1]).toBeGreaterThan(100); expect(grey[1]).toBeLessThan(156);
    expect(Array.from(windowLevelToGrey([0, 300], info, 150, 300, true))).toEqual([255, 0]);
    expect(autoWindow([10, 110], info)).toEqual({ center: 60, width: 100 });
  });
  it("measures in millimetres only when pixel spacing is known", () => {
    expect(measureDistance({ x: 0, y: 0 }, { x: 4, y: 0 }, [0.5, 0.25])).toEqual({ value: 1, unit: "mm" });
    expect(measureDistance({ x: 0, y: 0 }, { x: 3, y: 4 }, null)).toEqual({ value: 5, unit: "px" });
  });
});
