import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ApiError, badRequest } from "./errors";
import { getStorageEndpoint, getStorageRegion } from "./storage-config";
import { storageCredentials } from "./storage-credentials";

/**
 * Private object storage (any S3-compatible service). Files are never public:
 * clients upload and download only through short-lived presigned URLs that the
 * server issues after checking permissions.
 */

let cached: { client: S3Client; bucket: string } | null = null;

export function getStorage() {
  if (cached) return cached;
  const { S3_BUCKET, S3_REGION, S3_ENDPOINT } = process.env;
  const endpoint = getStorageEndpoint(S3_ENDPOINT);
  const credentials = storageCredentials(endpoint);
  if (!S3_BUCKET || !credentials) {
    throw new ApiError(503, "File storage is not configured");
  }
  const region = getStorageRegion(S3_REGION, endpoint);
  cached = {
    bucket: S3_BUCKET,
    client: new S3Client({
      region,
      endpoint,
      forcePathStyle: Boolean(endpoint && !endpoint.includes("amazonaws.com")),
      credentials,
    }),
  };
  return cached;
}

export const UPLOAD_URL_TTL_SECONDS = 300;
export const DOWNLOAD_URL_TTL_SECONDS = 60;

/** A URL the browser can PUT the file to. The content type is bound to the signature. */
export function presignUpload(
  key: string,
  contentType: string,
  sizeBytes: number,
) {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
    }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS },
  );
}

/** A short-lived URL for downloading a stored file under its original name. */
export function presignDownload(key: string, fileName: string) {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    }),
    { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
  );
}

/** A short-lived URL that displays a stored file in the browser (PDF or image) rather than downloading it. */
export function presignView(key: string, fileName: string) {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    }),
    { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
  );
}

/** Size and first bytes of an uploaded object, or a 400 if it was never uploaded. */
export async function inspectObject(
  key: string,
): Promise<{ sizeBytes: number; head: Uint8Array; etag: string | undefined }> {
  const { client, bucket } = getStorage();
  try {
    const meta = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
    );
    const part = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key, Range: "bytes=0-255" }),
    );
    const head = (await part.Body?.transformToByteArray()) ?? new Uint8Array();
    return { sizeBytes: meta.ContentLength ?? 0, head, etag: meta.ETag };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw badRequest("Upload not found. Please upload the file again.");
  }
}

/**
 * Server-side copy of an object (browser-writable staging key -> server-only
 * final key). `ifMatchEtag`, when provided, makes the copy conditional on the
 * inspected version so content swapped between inspect and copy is rejected.
 */
export async function copyObject(
  sourceKey: string,
  destKey: string,
  ifMatchEtag?: string,
  contentType?: string,
): Promise<void> {
  const { client, bucket } = getStorage();
  try {
    await client.send(
      new CopyObjectCommand({
        Bucket: bucket,
        CopySource: `${bucket}/${sourceKey}`,
        Key: destKey,
        ...(ifMatchEtag ? { CopySourceIfMatch: ifMatchEtag } : {}),
        // REPLACE (not the default COPY) so the detected content type actually
        // replaces the browser-supplied metadata on the copied object.
        ...(contentType
          ? { ContentType: contentType, MetadataDirective: "REPLACE" as const }
          : {}),
      }),
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw badRequest("Upload not found. Please upload the file again.");
  }
}

/** The web stream and content type of a stored object, for streaming it to a response. */
export async function getObjectStream(
  key: string,
): Promise<{ stream: ReadableStream | null; contentType: string | undefined }> {
  const { client, bucket } = getStorage();
  const result = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  return {
    stream: result.Body?.transformToWebStream() ?? null,
    contentType: result.ContentType,
  };
}

export async function deleteObject(key: string): Promise<void> {
  const { client, bucket } = getStorage();
  try {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    console.error("Failed to delete object:", key, error);
  }
}

/**
 * Resumable multipart transfer for large diagnostic studies. Sessions are
 * created server-side, parts are uploaded directly from the browser through
 * short-lived presigned URLs, and completion is verified from the storage
 * service's own part list — never from client-supplied ETags.
 */
export const PART_URL_TTL_SECONDS = 3600;

export async function createMultipartUpload(key: string, contentType: string): Promise<string> {
  const { client, bucket } = getStorage();
  const result = await client.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }));
  if (!result.UploadId) throw badRequest("Storage refused the upload. Please retry the file.");
  return result.UploadId;
}

export async function presignPartUpload(key: string, uploadId: string, partNumber: number): Promise<string> {
  const { client, bucket } = getStorage();
  return getSignedUrl(
    client,
    new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }),
    { expiresIn: PART_URL_TTL_SECONDS },
  );
}

/** The parts the storage service actually holds, for resume and completion. */
export async function listUploadedParts(key: string, uploadId: string): Promise<{ partNumber: number; etag: string; sizeBytes: number }[]> {
  const { client, bucket } = getStorage();
  const parts: { partNumber: number; etag: string; sizeBytes: number }[] = [];
  let marker: number | undefined;
  for (;;) {
    const page = await client.send(new ListPartsCommand({ Bucket: bucket, Key: key, UploadId: uploadId, ...(marker === undefined ? {} : { PartNumberMarker: String(marker) }) }));
    for (const part of page.Parts ?? []) {
      if (part.PartNumber && part.ETag) parts.push({ partNumber: part.PartNumber, etag: part.ETag, sizeBytes: part.Size ?? 0 });
    }
    if (!page.IsTruncated || page.NextPartNumberMarker === undefined) break;
    marker = Number(page.NextPartNumberMarker);
  }
  return parts.sort((a, b) => a.partNumber - b.partNumber);
}

export async function completeMultipartUpload(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void> {
  const { client, bucket } = getStorage();
  if (parts.length === 0) throw badRequest("No upload parts were received. Please retry the file.");
  await client.send(new CompleteMultipartUploadCommand({
    Bucket: bucket,
    Key: key,
    UploadId: uploadId,
    MultipartUpload: { Parts: [...parts].sort((a, b) => a.partNumber - b.partNumber).map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })) },
  }));
}

export async function abortMultipartUpload(key: string, uploadId: string): Promise<void> {
  const { client, bucket } = getStorage();
  try {
    await client.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }));
  } catch (error) {
    console.error("Failed to abort multipart upload:", key, error);
  }
}

/** Server-side write for data the platform itself produces (never a browser upload). */
export async function writeObject(key: string, body: Uint8Array, contentType: string): Promise<void> {
  const { client, bucket } = getStorage();
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

/** Whole object in memory: only for files already limited to the upload maximum. */
export async function readObject(key: string): Promise<Uint8Array> {
  const { client, bucket } = getStorage();
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!result.Body) throw badRequest("The file is empty");
  return result.Body.transformToByteArray();
}

/** The first `length` bytes of an object, e.g. a file header. */
export async function readObjectStart(key: string, length: number): Promise<Uint8Array> {
  const { client, bucket } = getStorage();
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${length - 1}` }));
  return (await result.Body?.transformToByteArray()) ?? new Uint8Array();
}
