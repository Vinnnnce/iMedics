import { createHash } from "node:crypto";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getStorage } from "../storage";

/** First `bytes` bytes of an object (enough for any DICOM header up to pixel data). */
export async function readObjectHead(key: string, bytes = 1_048_576): Promise<Uint8Array> {
  const { client, bucket } = getStorage();
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${bytes - 1}` }));
  return (await res.Body?.transformToByteArray()) ?? new Uint8Array();
}

/** Streaming SHA-256 of a stored object, so integrity is recorded without holding the file in memory. */
export async function hashObject(key: string): Promise<{ sha256: string; sizeBytes: number }> {
  const { client, bucket } = getStorage();
  const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const hash = createHash("sha256");
  let size = 0;
  const stream = res.Body?.transformToWebStream();
  if (!stream) return { sha256: hash.digest("hex"), sizeBytes: 0 };
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash.update(value); size += value.byteLength;
  }
  return { sha256: hash.digest("hex"), sizeBytes: size };
}
