// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { needsConversion, preparePhoto } from "./prepare-photo";

afterEach(() => vi.restoreAllMocks());
const big = 6 * 1024 * 1024;

it("converts HEIC and oversized photos only", () => {
  expect(needsConversion({ name: "IMG_1.HEIC", type: "", size: 10 })).toBe(true);
  expect(needsConversion({ name: "a.jpg", type: "image/jpeg", size: big })).toBe(true);
  expect(needsConversion({ name: "a.jpg", type: "image/jpeg", size: 10 })).toBe(false);
  expect(needsConversion({ name: "scan.pdf", type: "application/pdf", size: big })).toBe(false);
});

it("returns a JPEG, or the original when the browser cannot decode it", async () => {
  const file = new File(["x"], "IMG_1.heic", { type: "image/heic" });
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  HTMLImageElement.prototype.decode = vi.fn().mockRejectedValueOnce(new Error("no")).mockResolvedValue(undefined);
  expect(await preparePhoto(file)).toBe(file);

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["y"], { type: "image/jpeg" })));
  const out = await preparePhoto(file);
  expect([out.name, out.type]).toEqual(["IMG_1.jpg", "image/jpeg"]);
});
