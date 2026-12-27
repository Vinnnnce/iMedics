import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findPatient: vi.fn(),
  findLanguages: vi.fn(),
  searchProviders: vi.fn(),
  discoveryFilterOptions: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    patient: { findFirst: mocks.findPatient },
    supportedLanguage: { findMany: mocks.findLanguages },
  },
}));
vi.mock("@/lib/guards", () => ({
  requirePageRole: vi.fn().mockResolvedValue({ id: "patient-user" }),
}));
vi.mock("@/lib/discovery/search", () => ({
  searchProviders: mocks.searchProviders,
  discoveryFilterOptions: mocks.discoveryFilterOptions,
}));
vi.mock("@/components/discovery/use-my-location", () => ({ UseMyLocation: () => null }));

import FindCarePage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.findPatient.mockResolvedValue({ languagePreferences: [] });
  mocks.findLanguages.mockResolvedValue([]);
  mocks.discoveryFilterOptions.mockResolvedValue({ specialties: [] });
  mocks.searchProviders.mockResolvedValue({
    results: [],
    total: 0,
    page: 1,
    pageSize: 12,
    hasMore: false,
    limited: false,
  });
});

it.each(["HOSPITAL", "LABORATORY", "DIAGNOSTIC_CENTRE", "PHARMACY"])(
  "shows doctors only when the URL requests %s",
  async (requestedType) => {
    const html = renderToStaticMarkup(
      await FindCarePage({ searchParams: Promise.resolve({ type: requestedType }) }),
    );

    expect(mocks.searchProviders).toHaveBeenCalledWith(
      expect.objectContaining({ type: "DOCTOR" }),
    );
    expect(mocks.discoveryFilterOptions).toHaveBeenCalledWith("DOCTOR");
    expect(html).toContain("Find doctors");
    expect(html).toContain(">Doctors</a>");
    expect(html).not.toMatch(/Hospital|Laborator|Diagnostic centre|Pharmacy/);
  },
);

it("shows a doctor's profile photo in the patient results list", async () => {
  mocks.searchProviders.mockResolvedValueOnce({
    results: [{
      id: "doctor-1",
      type: "DOCTOR",
      name: "Dr Example",
      avatarUrl: "/api/profile-images/doctor-1/avatar",
      subtitle: "Cardiology",
      href: "/doctors/doctor-1",
      verified: true,
      rating: 0,
      ratingCount: 0,
      city: null,
      state: null,
      country: null,
      latitude: null,
      longitude: null,
      distanceKm: null,
      distanceLabel: null,
      languages: [],
      services: [],
      consultationModes: [],
      fee: null,
      currency: null,
      reasons: [],
    }],
    total: 1,
    page: 1,
    pageSize: 12,
    hasMore: false,
    limited: false,
  });

  const html = renderToStaticMarkup(
    await FindCarePage({ searchParams: Promise.resolve({}) }),
  );

  expect(html).toContain('src="/api/profile-images/doctor-1/avatar"');
  expect(html).toContain('alt="Dr Example profile image"');
});
