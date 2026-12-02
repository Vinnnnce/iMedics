/**
 * Minimal, dependency-free DICOM Part-10 reader (isomorphic: server registration and browser viewer share it).
 *
 * Reads the metadata the platform needs and exposes uncompressed pixel data. It NEVER rewrites the file: the original
 * bytes stay in storage untouched. Compressed transfer syntaxes (JPEG, JPEG 2000, RLE, …) are recognised and reported as
 * `decodable: false` so the UI can say so honestly instead of showing a wrong image.
 */

const TS_IMPLICIT_LE = "1.2.840.10008.1.2";
const TS_EXPLICIT_LE = "1.2.840.10008.1.2.1";
const LONG_VR = new Set(["OB", "OW", "OF", "OD", "OL", "OV", "SQ", "UC", "UR", "UT", "UN"]);
const UNDEFINED = 0xffffffff;

export const TAGS = {
  SOPClassUID: 0x00080016, SOPInstanceUID: 0x00080018, StudyDate: 0x00080020, AccessionNumber: 0x00080050, Modality: 0x00080060,
  StudyDescription: 0x00081030, SeriesDescription: 0x0008103e, PatientName: 0x00100010, PatientID: 0x00100020, PatientBirthDate: 0x00100030, PatientSex: 0x00100040,
  BodyPartExamined: 0x00180015, StudyInstanceUID: 0x0020000d, SeriesInstanceUID: 0x0020000e, SeriesNumber: 0x00200011, InstanceNumber: 0x00200013,
  SamplesPerPixel: 0x00280002, PhotometricInterpretation: 0x00280004, NumberOfFrames: 0x00280008, Rows: 0x00280010, Columns: 0x00280011, PixelSpacing: 0x00280030,
  BitsAllocated: 0x00280100, BitsStored: 0x00280101, PixelRepresentation: 0x00280103, WindowCenter: 0x00281050, WindowWidth: 0x00281051,
  RescaleIntercept: 0x00281052, RescaleSlope: 0x00281053, TransferSyntaxUID: 0x00020010, PixelData: 0x7fe00010,
} as const;

export interface DicomInfo {
  transferSyntax: string;
  decodable: boolean;
  sopInstanceUid: string; studyInstanceUid: string; seriesInstanceUid: string;
  modality: string; studyDate: string | null; accessionNumber: string | null; studyDescription: string | null; seriesDescription: string | null; bodyPart: string | null;
  patientName: string | null; patientId: string | null; patientBirthDate: string | null; patientSex: string | null;
  seriesNumber: number | null; instanceNumber: number | null;
  rows: number; columns: number; frames: number; samplesPerPixel: number; bitsAllocated: number; bitsStored: number; pixelRepresentation: number;
  photometric: string; pixelSpacing: [number, number] | null;
  windowCenter: number | null; windowWidth: number | null; rescaleSlope: number; rescaleIntercept: number;
  pixelDataOffset: number | null; pixelDataLength: number | null;
}

export class DicomError extends Error {}

const ascii = (bytes: Uint8Array, start: number, end: number) => {
  let s = "";
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]);
  return s;
};
const clean = (s: string) => s.replace(/[\0 ]+$/g, "").replace(/^ +/, "");

/** Skip an undefined-length element (sequence / encapsulated pixel data), returning the offset after its delimiter. */
function skipUndefined(view: DataView, start: number): number {
  let o = start;
  while (o + 8 <= view.byteLength) {
    const group = view.getUint16(o, true), elem = view.getUint16(o + 2, true), len = view.getUint32(o + 4, true);
    o += 8;
    if (group === 0xfffe && elem === 0xe0dd) return o; // sequence delimiter
    if (group === 0xfffe && elem === 0xe000) { // item
      o = len === UNDEFINED ? skipItemUndefined(view, o) : o + len;
    } else throw new DicomError("Malformed sequence");
  }
  return view.byteLength;
}
function skipItemUndefined(view: DataView, start: number): number {
  // Inside an undefined-length item the content is a dataset, ended by (FFFE,E00D). Elements are explicit/implicit alike for skipping: read as implicit headers.
  let o = start;
  while (o + 8 <= view.byteLength) {
    const group = view.getUint16(o, true), elem = view.getUint16(o + 2, true);
    if (group === 0xfffe && elem === 0xe00d) return o + 8;
    // Heuristic-free skip: nested datasets in practice use the file's VR style, so detect explicit VR by two uppercase letters.
    const b4 = view.getUint8(o + 4), b5 = view.getUint8(o + 5);
    const explicit = b4 >= 0x41 && b4 <= 0x5a && b5 >= 0x41 && b5 <= 0x5a;
    let len: number, header: number;
    if (explicit) {
      const vr = String.fromCharCode(b4, b5);
      if (LONG_VR.has(vr)) { len = view.getUint32(o + 8, true); header = 12; } else { len = view.getUint16(o + 6, true); header = 8; }
    } else { len = view.getUint32(o + 4, true); header = 8; }
    o += header;
    o = len === UNDEFINED ? skipUndefined(view, o) : o + len;
  }
  return view.byteLength;
}

/** Parse the header of a DICOM file held in memory (at least up to PixelData; pass the whole file for pixel access). */
export function parseDicom(buffer: ArrayBuffer | Uint8Array): DicomInfo {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 140 || ascii(bytes, 128, 132) !== "DICM") throw new DicomError("Not a DICOM Part-10 file");

  let offset = 132;
  let transferSyntax = TS_EXPLICIT_LE;
  const values = new Map<number, string | number | number[]>();
  let pixelOffset: number | null = null, pixelLength: number | null = null;

  let explicit = true; // file meta group (0002) is always explicit VR little endian
  while (offset + 8 <= view.byteLength) {
    const group = view.getUint16(offset, true);
    if (group !== 0x0002) explicit = transferSyntax !== TS_IMPLICIT_LE;
    const elem = view.getUint16(offset + 2, true);
    const tag = ((group << 16) | elem) >>> 0;
    let vr = "", length: number, header: number;
    if (explicit || group === 0x0002) {
      vr = String.fromCharCode(view.getUint8(offset + 4), view.getUint8(offset + 5));
      if (LONG_VR.has(vr)) { length = view.getUint32(offset + 8, true); header = 12; } else { length = view.getUint16(offset + 6, true); header = 8; }
    } else { length = view.getUint32(offset + 4, true); header = 8; }
    const dataStart = offset + header;

    if (tag === TAGS.PixelData) {
      pixelOffset = dataStart;
      pixelLength = length === UNDEFINED ? null : length;
      break;
    }
    if (length === UNDEFINED) { offset = skipUndefined(view, dataStart); continue; }
    if (dataStart + length > view.byteLength) break; // truncated header read (caller supplied a prefix)

    // vr is empty for implicit VR; infer from the tags we read
    const kind = vr || IMPLICIT_VR[tag] || "";
    if (tag in WANTED) {
      if (kind === "US") values.set(tag, view.getUint16(dataStart, true));
      else if (kind === "UL") values.set(tag, view.getUint32(dataStart, true));
      else if (kind === "SS") values.set(tag, view.getInt16(dataStart, true));
      else if (kind === "IS" || kind === "DS") values.set(tag, clean(ascii(bytes, dataStart, dataStart + length)).split("\\").map(Number));
      else values.set(tag, clean(ascii(bytes, dataStart, dataStart + length)));
    }
    if (tag === TAGS.TransferSyntaxUID) transferSyntax = clean(ascii(bytes, dataStart, dataStart + length));
    offset = dataStart + length;
  }

  const str = (t: number): string | null => { const v = values.get(t); return typeof v === "string" && v ? v : null; };
  const num = (t: number): number | null => { const v = values.get(t); if (typeof v === "number") return v; if (Array.isArray(v) && Number.isFinite(v[0])) return v[0]; if (typeof v === "string" && v !== "" && Number.isFinite(Number(v))) return Number(v); return null; };
  const sopInstanceUid = str(TAGS.SOPInstanceUID), studyInstanceUid = str(TAGS.StudyInstanceUID), seriesInstanceUid = str(TAGS.SeriesInstanceUID);
  if (!sopInstanceUid || !studyInstanceUid || !seriesInstanceUid) throw new DicomError("Missing required DICOM identifiers (study/series/SOP instance UID)");
  const spacing = values.get(TAGS.PixelSpacing);
  const rows = num(TAGS.Rows) ?? 0, columns = num(TAGS.Columns) ?? 0;
  return {
    transferSyntax, decodable: transferSyntax === TS_EXPLICIT_LE || transferSyntax === TS_IMPLICIT_LE,
    sopInstanceUid, studyInstanceUid, seriesInstanceUid, modality: str(TAGS.Modality) ?? "OT",
    studyDate: str(TAGS.StudyDate), accessionNumber: str(TAGS.AccessionNumber), studyDescription: str(TAGS.StudyDescription),
    seriesDescription: str(TAGS.SeriesDescription), bodyPart: str(TAGS.BodyPartExamined),
    patientName: str(TAGS.PatientName), patientId: str(TAGS.PatientID), patientBirthDate: str(TAGS.PatientBirthDate), patientSex: str(TAGS.PatientSex),
    seriesNumber: num(TAGS.SeriesNumber), instanceNumber: num(TAGS.InstanceNumber),
    rows, columns, frames: num(TAGS.NumberOfFrames) ?? 1, samplesPerPixel: num(TAGS.SamplesPerPixel) ?? 1,
    bitsAllocated: num(TAGS.BitsAllocated) ?? 16, bitsStored: num(TAGS.BitsStored) ?? 16, pixelRepresentation: num(TAGS.PixelRepresentation) ?? 0,
    photometric: str(TAGS.PhotometricInterpretation) ?? "MONOCHROME2",
    pixelSpacing: Array.isArray(spacing) && spacing.length >= 2 && spacing.every(Number.isFinite) ? [spacing[0], spacing[1]] : null,
    windowCenter: num(TAGS.WindowCenter), windowWidth: num(TAGS.WindowWidth),
    rescaleSlope: num(TAGS.RescaleSlope) ?? 1, rescaleIntercept: num(TAGS.RescaleIntercept) ?? 0,
    pixelDataOffset: pixelOffset, pixelDataLength: pixelLength,
  };
}

const WANTED: Record<number, true> = Object.fromEntries(Object.values(TAGS).filter((t) => t !== TAGS.PixelData).map((t) => [t, true]));
const IMPLICIT_VR: Record<number, string> = {
  [TAGS.Rows]: "US", [TAGS.Columns]: "US", [TAGS.BitsAllocated]: "US", [TAGS.BitsStored]: "US", [TAGS.PixelRepresentation]: "US", [TAGS.SamplesPerPixel]: "US",
  [TAGS.NumberOfFrames]: "IS", [TAGS.PixelSpacing]: "DS", [TAGS.WindowCenter]: "DS", [TAGS.WindowWidth]: "DS", [TAGS.RescaleIntercept]: "DS", [TAGS.RescaleSlope]: "DS",
  [TAGS.SeriesNumber]: "IS", [TAGS.InstanceNumber]: "IS",
};

/** Raw pixel values of one frame as a typed array (native, uncompressed monochrome or RGB only). */
export function frameSamples(info: DicomInfo, file: Uint8Array, frame = 0): Int16Array | Uint16Array | Uint8Array {
  if (!info.decodable) throw new DicomError("This transfer syntax is compressed and cannot be shown in the built-in viewer");
  if (info.pixelDataOffset == null) throw new DicomError("No pixel data");
  const samples = info.rows * info.columns * info.samplesPerPixel;
  const bytesPer = info.bitsAllocated / 8;
  const start = file.byteOffset + info.pixelDataOffset + frame * samples * bytesPer;
  if (frame < 0 || frame >= info.frames || start + samples * bytesPer > file.byteOffset + file.byteLength) throw new DicomError("Frame out of range or pixel data truncated");
  if (info.bitsAllocated === 8) return new Uint8Array(file.buffer, start, samples);
  if (info.bitsAllocated !== 16) throw new DicomError("Only 8- and 16-bit pixel data is supported");
  // copy to guarantee alignment for typed-array views
  const copy = file.buffer.slice(start, start + samples * 2);
  return info.pixelRepresentation === 1 ? new Int16Array(copy) : new Uint16Array(copy);
}
