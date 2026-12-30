import type { NextConfig } from "next";
import { cspHeader } from "./src/lib/csp";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera and microphone are off until video consultations ship.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Embedded Unicode fonts for server-side PDF rendering (src/lib/his/pdf.ts).
  outputFileTracingIncludes: { "/api/**/*": ["./assets/fonts/**/*"] },
  // Next 16 blocks cross-origin dev resources (HMR) unless the origin is allowed.
  allowedDevOrigins: ["127.0.0.1", "localhost"],

  async headers() {
    const csp = cspHeader();
    return [
      { source: "/:path*", headers: csp ? [...securityHeaders, csp] : securityHeaders },
      // API responses can contain patient data: never cache them.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // The worker must be revalidated so deployments are picked up promptly,
      // and it is allowed to control the whole origin.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
      // The offline shell is a public static page; keep it fresh enough to match
      // the current worker version.
      {
        source: "/offline.html",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
