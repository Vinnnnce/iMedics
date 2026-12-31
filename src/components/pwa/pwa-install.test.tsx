// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PwaInstallProvider } from "./pwa-install";
import { DownloadAppSection } from "./download-app-section";
import { INSTALL_STORAGE_KEYS } from "@/lib/pwa/platform";

function stubMatchMedia(standalone: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("standalone") ? standalone : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function renderProvider(ui = createElement("p", null, "app")) {
  return render(createElement(PwaInstallProvider, { delayMs: 1000 }, ui));
}

beforeEach(() => {
  window.localStorage.clear();
  stubMatchMedia(false);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("install notification", () => {
  it("appears on the homepage after the delay with the approved copy", () => {
    renderProvider();
    expect(screen.queryByTestId("pwa-install-toast")).toBeNull();
    act(() => { vi.advanceTimersByTime(1000); });
    const toast = screen.getByTestId("pwa-install-toast");
    expect(toast.textContent).toContain("Install Medic1905 App");
    expect(toast.textContent).toContain("Get convenient access to Medic1905 directly from your device.");
    expect(toast.textContent).toContain("Install App");
    expect(toast.textContent).toContain("Learn How");
    expect(toast.textContent).toContain("Not Now");
  });

  it("records dismissal and stays hidden for the snooze window", () => {
    renderProvider();
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(screen.getByText("Not Now"));
    expect(screen.queryByTestId("pwa-install-toast")).toBeNull();
    expect(window.localStorage.getItem(INSTALL_STORAGE_KEYS.dismissed)).toBeTruthy();
  });

  it("stays away after a refresh, even if it was ignored", () => {
    const first = renderProvider();
    act(() => { vi.advanceTimersByTime(1000); });
    first.unmount();
    renderProvider();
    act(() => { window.dispatchEvent(new Event("medicinstallprompt")); vi.advanceTimersByTime(5000); });
    expect(screen.queryByTestId("pwa-install-toast")).toBeNull();
  });

  it("does not appear once the app is already installed", () => {
    stubMatchMedia(true);
    renderProvider();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByTestId("pwa-install-toast")).toBeNull();
  });

  it("opens the platform guide from Learn How", () => {
    renderProvider();
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(screen.getByText("Learn How"));
    expect(screen.getByTestId("pwa-install-guide")).toBeTruthy();
    expect(screen.queryByTestId("pwa-install-toast")).toBeNull();
    expect(screen.getByText("Install on Windows")).toBeTruthy();
  });
});

describe("footer download section", () => {
  it("offers all four platforms without linking to nonexistent installers", () => {
    render(createElement(DownloadAppSection));
    const section = screen.getByTestId("download-app-section");
    expect(section.textContent).toContain("DOWNLOAD MEDIC1905 APP");
    expect(section.textContent).toContain("Install Medic1905 on your device for convenient access");
    for (const label of ["Windows App", "iPhone App", "iPad App", "Android App"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(section.querySelectorAll("a")).toHaveLength(0);
    expect(section.textContent).not.toMatch(/\.apk|\.exe|\.ipa/i);
  });
});
