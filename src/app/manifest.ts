import type { MetadataRoute } from "next";

/**
 * Web app manifest for the Medic1905 PWA.
 *
 * One manifest serves every platform: Windows and Android install it through
 * the browser, iOS and iPadOS use Add to Home Screen. The start URL is the
 * public entry point, which already routes signed-in users to their own
 * authorised dashboard and anonymous visitors to the public homepage.
 */
export default function manifest(): MetadataRoute.Manifest {
  const icon = (size: number) => `/icons/icon-${size}.png`;
  return {
    name: "Medic1905",
    short_name: "Medic1905",
    description: "Healthcare and telemedicine platform",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    theme_color: "#1352A3",
    background_color: "#FFFFFF",
    lang: "en",
    dir: "ltr",
    categories: ["health", "medical", "healthcare"],
    prefer_related_applications: false,
    icons: [
      { src: icon(72), sizes: "72x72", type: "image/png", purpose: "any" },
      { src: icon(96), sizes: "96x96", type: "image/png", purpose: "any" },
      { src: icon(128), sizes: "128x128", type: "image/png", purpose: "any" },
      { src: icon(144), sizes: "144x144", type: "image/png", purpose: "any" },
      { src: icon(152), sizes: "152x152", type: "image/png", purpose: "any" },
      { src: icon(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icon(256), sizes: "256x256", type: "image/png", purpose: "any" },
      { src: icon(384), sizes: "384x384", type: "image/png", purpose: "any" },
      { src: icon(512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Find a doctor",
        short_name: "Doctors",
        description: "Browse verified doctors and book a consultation",
        url: "/doctors",
        icons: [{ src: icon(192), sizes: "192x192", type: "image/png" }],
      },
      {
        name: "My appointments",
        short_name: "Appointments",
        description: "View your upcoming appointments",
        url: "/patient/appointments",
        icons: [{ src: icon(192), sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
