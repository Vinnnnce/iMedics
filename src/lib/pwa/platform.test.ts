import { describe, expect, it } from "vitest";
import {
  detectPlatform, isStandalone, readInstallState, rememberDismissal, rememberInstalled,
  shouldShowInstallToast, supportsNativePrompt, INSTALL_STORAGE_KEYS,
} from "@/lib/pwa/platform";

describe("detectPlatform", () => {
  it("detects Windows, Android, iPhone and iPad", () => {
    expect(detectPlatform({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" })).toBe("windows");
    expect(detectPlatform({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)" })).toBe("android");
    expect(detectPlatform({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" })).toBe("ios");
    expect(detectPlatform({ userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)" })).toBe("ipados");
  });

  it("treats a touch-capable Macintosh as an iPad", () => {
    expect(detectPlatform({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      platform: "MacIntel",
      maxTouchPoints: 5,
    })).toBe("ipados");
    expect(detectPlatform({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      platform: "MacIntel",
      maxTouchPoints: 0,
    })).toBe("other");
  });

  it("falls back to other for unknown or empty input", () => {
    expect(detectPlatform({ userAgent: "" })).toBe("other");
    expect(detectPlatform({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)" })).toBe("other");
  });
});

describe("install availability", () => {
  it("only offers the native prompt where browsers support it", () => {
    expect(supportsNativePrompt("windows")).toBe(true);
    expect(supportsNativePrompt("android")).toBe(true);
    expect(supportsNativePrompt("ios")).toBe(false);
    expect(supportsNativePrompt("ipados")).toBe(false);
  });

  it("detects standalone display", () => {
    expect(isStandalone(true, false)).toBe(true);
    expect(isStandalone(false, true)).toBe(true);
    expect(isStandalone(false, false)).toBe(false);
  });
});

describe("install toast timing", () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 1_700_000_000_000;

  it("shows for a new visitor", () => {
    expect(shouldShowInstallToast({ installed: false, dismissedAt: null, now })).toBe(true);
  });

  it("stays hidden after installation or a recent dismissal", () => {
    expect(shouldShowInstallToast({ installed: true, dismissedAt: null, now })).toBe(false);
    expect(shouldShowInstallToast({ installed: false, dismissedAt: now - day, now })).toBe(false);
  });

  it("returns after the snooze window", () => {
    expect(shouldShowInstallToast({ installed: false, dismissedAt: now - 31 * day, now })).toBe(true);
  });
});

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => { data[key] = value; },
  };
}

describe("install storage", () => {
  it("reads and records dismissal and installation without touching clinical data", () => {
    const storage = fakeStorage();
    expect(readInstallState(storage)).toEqual({ installed: false, dismissedAt: null });
    rememberDismissal(storage, 1234);
    rememberInstalled(storage);
    expect(storage.data[INSTALL_STORAGE_KEYS.dismissed]).toBe("1234");
    expect(readInstallState(storage)).toEqual({ installed: true, dismissedAt: 1234 });
  });

  it("survives unavailable or throwing storage", () => {
    expect(readInstallState(null)).toEqual({ installed: false, dismissedAt: null });
    const throwing = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(readInstallState(throwing)).toEqual({ installed: false, dismissedAt: null });
    expect(() => rememberDismissal(throwing)).not.toThrow();
    expect(() => rememberInstalled(throwing)).not.toThrow();
  });
});
