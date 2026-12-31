import { bearerFor, urlProblem } from "./dicomweb";

/** WADO-RS retrieval, one instance at a time so memory stays bounded. */

export const MAX_IMPORT_INSTANCES = 200;
export const MAX_INSTANCE_BYTES = 100 * 1024 * 1024;
export const MAX_IMPORT_BYTES = 400 * 1024 * 1024;

export class PacsError extends Error {}

const UID = /^[0-9.]{1,64}$/;
export const isUid = (value: unknown): value is string => typeof value === "string" && UID.test(value);

export interface InstanceRef { seriesUid: string; sopUid: string }

export function parseInstanceRefs(json: unknown): InstanceRef[] {
  if (!Array.isArray(json)) return [];
  return (json as Record<string, { Value?: unknown[] }>[]).flatMap((item) => {
    const seriesUid = item["0020000E"]?.Value?.[0];
    const sopUid = item["00080018"]?.Value?.[0];
    return isUid(seriesUid) && isUid(sopUid) ? [{ seriesUid, sopUid }] : [];
  });
}

/** The first part of a multipart/related body, or the body itself when it is a bare DICOM file. */
export function dicomPart(body: Buffer, contentType: string): Buffer {
  if (!/^multipart\//i.test(contentType)) return body;
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (!boundary) throw new PacsError("The PACS sent an unreadable reply");
  const open = body.indexOf(`--${boundary}`);
  const start = open < 0 ? -1 : body.indexOf("\r\n\r\n", open);
  const end = start < 0 ? -1 : body.indexOf(`\r\n--${boundary}`, start + 4);
  if (end < 0) throw new PacsError("The PACS sent an incomplete image");
  return body.subarray(start + 4, end);
}

interface Endpoint { wadoBaseUrl: string; qidoBaseUrl: string; authSecretRef: string | null }

async function request(endpoint: Endpoint, url: string, accept: string): Promise<Response> {
  const problem = urlProblem(url);
  if (problem) throw new PacsError(problem);
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: accept, ...bearerFor(endpoint.authSecretRef) }, redirect: "manual", signal: AbortSignal.timeout(60_000) });
  } catch {
    throw new PacsError("The PACS did not respond");
  }
  if (!res.ok) throw new PacsError(`The PACS returned ${res.status}`);
  return res;
}

async function readCapped(res: Response, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (!res.body) throw new PacsError("The PACS sent an empty reply");
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > limit) throw new PacsError("An image is too large to import");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const trim = (base: string) => base.replace(/\/+$/, "");

export async function listInstances(endpoint: Endpoint, studyUid: string): Promise<InstanceRef[]> {
  // One more than the cap, so an oversized study is refused rather than silently cut short.
  const res = await request(endpoint, `${trim(endpoint.qidoBaseUrl)}/studies/${studyUid}/instances?limit=${MAX_IMPORT_INSTANCES + 1}`, "application/dicom+json");
  const refs = res.status === 204 ? [] : parseInstanceRefs(await res.json());
  if (refs.length === 0) throw new PacsError("The PACS has no images for this study");
  if (refs.length > MAX_IMPORT_INSTANCES) throw new PacsError(`Studies over ${MAX_IMPORT_INSTANCES} images cannot be imported`);
  return refs;
}

export async function retrieveInstance(endpoint: Endpoint, studyUid: string, ref: InstanceRef): Promise<Buffer> {
  const url = `${trim(endpoint.wadoBaseUrl)}/studies/${studyUid}/series/${ref.seriesUid}/instances/${ref.sopUid}`;
  const res = await request(endpoint, url, 'multipart/related; type="application/dicom"; transfer-syntax=*');
  // Allow a little over the image limit for the multipart wrapper.
  return dicomPart(await readCapped(res, MAX_INSTANCE_BYTES + 4096), res.headers.get("content-type") ?? "");
}
