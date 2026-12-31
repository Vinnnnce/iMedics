/**
 * Browser helper: make a phone photo uploadable. iPhone photos are often HEIC or larger than the
 * upload limit, so those are redrawn as a smaller JPEG. Everything else (PDF, DICOM, a small
 * JPEG/PNG/WebP) is returned untouched, as is any photo the browser cannot decode.
 */
const KEEP_BYTES = 4 * 1024 * 1024; // under the smallest upload limit (5 MB)
const MAX_SIDE = 2560;

export function needsConversion(file: Pick<File, "name" | "type" | "size">): boolean {
  if (/^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name)) return true;
  return /^image\/(jpe?g|png|webp)$/.test(file.type) && file.size > KEEP_BYTES;
}

export async function preparePhoto(file: File): Promise<File> {
  if (!needsConversion(file)) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob ? new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" }) : file;
  } catch {
    return file; // the caller's own type and size checks then explain what is wrong
  } finally {
    URL.revokeObjectURL(url);
  }
}
