import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ImedicsHomepage } from "@/components/home/imedics-homepage";
import { siteUrl } from "@/lib/site-url";
import { getHomepageData } from "@/lib/home/home-data";
import { getPublicSection } from "@/lib/cms/store";

export const metadata: Metadata = {
  title: "Medic1905 — Online doctor consultations and telemedicine",
  description:
    "Book secure video and chat consultations with verified doctors on Medic1905, with follow-up care and prescriptions where supported.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "Medic1905",
    title: "Medic1905 — Telemedicine and online consultations",
    description:
      "Secure online consultations with verified healthcare professionals, follow-up care and access to your released medical information.",
    images: [{ url: "/home/hero-consultation.jpg", alt: "A doctor speaking with a patient during a video consultation" }],
  },
};

export default async function HomePage() {
  const user = await getCurrentUser();

  // Logged-out visitors get the public homepage; authenticated users keep the
  // existing role-based entry into the application, unchanged.
  if (!user) {
    const [home, heroSection] = await Promise.all([
      getHomepageData(),
      getPublicSection("home", "hero").catch(() => null),
    ]);

    const hero = heroSection
      ? {
          eyebrow: heroSection.content.eyebrow ?? "",
          heading: heroSection.content.heading ?? "",
          subheading: heroSection.content.subheading ?? "",
          primaryLabel: heroSection.content.primaryLabel ?? "",
          primaryHref: heroSection.content.primaryHref ?? "",
          secondaryLabel: heroSection.content.secondaryLabel ?? "",
          secondaryHref: heroSection.content.secondaryHref ?? "",
          imageUrl: heroSection.imageUrl ?? "",
          imageAlt: heroSection.imageAlt ?? "",
        }
      : undefined;
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Medic1905",
      url: siteUrl(),
      logo: `${siteUrl()}/medic1905-logo.png`,
      email: "Medic1905Support@shpinx.com",
    };
    return (
      <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ImedicsHomepage
        topDoctors={home.topDoctors}
        topFacilities={home.topFacilities}
        carouselAds={home.carouselAds}
        bannerAd={home.bannerAd}
        hero={hero}
      />
      </>
    );
  }

  if (user.status === "SUSPENDED" || user.status === "BANNED") {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold">Account unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This account has been suspended. Please contact support if you believe this is a mistake.
        </p>
      </div>
    );
  }

  // New accounts (and professionals awaiting verification) continue in the registration flow.
  if (!user.onboardingComplete || user.status === "PENDING") redirect("/auth/callback");

  switch (user.role) {
    case "ADMIN":
      redirect("/admin");
    case "DOCTOR":
      redirect("/doctor/dashboard");
    case "LAB_SCIENTIST":
      redirect("/lab/dashboard");
    default:
      redirect("/dashboard");
  }
}
