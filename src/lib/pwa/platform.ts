/**
 * Platform detection for the install experience.
 *
 * User-agent strings are unreliable on their own: iPadOS reports a desktop
 * Safari user agent by default, so an iPad is detected through touch support
 * plus a Mac platform. When detection is ambiguous the UI still lets the
 * visitor choose the correct instructions.
 */

export type PwaPlatform = "windows" | "android" | "ios" | "ipados" | "other";

export interface PlatformSignals {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
}

export function detectPlatform({ userAgent, platform = "", maxTouchPoints = 0 }: PlatformSignals): PwaPlatform {
  const ua = userAgent || "";
  if (/iPad/i.test(ua)) return "ipados";
  if (/iPhone|iPod/i.test(ua)) return "ios";
  // iPadOS 13+ presents a Macintosh user agent; a touch-capable "Mac" is an iPad.
  if (/Macintosh|MacIntel/i.test(platform || ua) && maxTouchPoints > 1) return "ipados";
  if (/Android/i.test(ua)) return "android";
  if (/Windows/i.test(ua)) return "windows";
  return "other";
}

/** Human label used in the guide and footer. */
export const PLATFORM_LABELS: Record<PwaPlatform, string> = {
  windows: "Windows",
  android: "Android",
  ios: "iPhone",
  ipados: "iPad",
  other: "your device",
};

/** Platforms that install through the browser's native prompt when it is available. */
export function supportsNativePrompt(platform: PwaPlatform): boolean {
  return platform === "windows" || platform === "android" || platform === "other";
}

export function isStandalone(displayModeStandalone: boolean, navigatorStandalone: boolean): boolean {
  return displayModeStandalone || navigatorStandalone;
}

const DISMISS_KEY = "medic1905.pwa.installDismissedAt";
const INSTALLED_KEY = "medic1905.pwa.installed";
export const DISMISS_DAYS = 30;

/** Whether the first-visit toast may be shown again, based only on non-clinical UI state. */
export function shouldShowInstallToast(options: {
  installed: boolean;
  dismissedAt: number | null;
  now: number;
  snoozeDays?: number;
}): boolean {
  if (options.installed) return false;
  if (options.dismissedAt == null) return true;
  const days = options.snoozeDays ?? DISMISS_DAYS;
  return options.now - options.dismissedAt >= days * 24 * 60 * 60 * 1000;
}

/** localStorage helpers: unavailable storage must never break the page. */
export function readInstallState(storage?: Pick<Storage, "getItem"> | null): { installed: boolean; dismissedAt: number | null } {
  try {
    if (!storage) return { installed: false, dismissedAt: null };
    const dismissed = Number(storage.getItem(DISMISS_KEY));
    return {
      installed: storage.getItem(INSTALLED_KEY) === "true",
      dismissedAt: Number.isFinite(dismissed) && dismissed > 0 ? dismissed : null,
    };
  } catch {
    return { installed: false, dismissedAt: null };
  }
}

export function rememberDismissal(storage?: Pick<Storage, "setItem"> | null, now = Date.now()): void {
  try {
    storage?.setItem(DISMISS_KEY, String(now));
  } catch {
    /* private mode or blocked storage: the toast simply shows next visit */
  }
}

export function rememberInstalled(storage?: Pick<Storage, "setItem"> | null): void {
  try {
    storage?.setItem(INSTALLED_KEY, "true");
  } catch {
    /* ignore */
  }
}

export const INSTALL_STORAGE_KEYS = { dismissed: DISMISS_KEY, installed: INSTALLED_KEY } as const;
