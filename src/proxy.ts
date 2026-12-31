import { NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Everything is private by default. Only the pages needed to sign in are public.
const isPublicRoute = createRouteMatcher([
  "/",
  "/auth/login(.*)",
  "/auth/signup(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",
  // Clerk sessions remain pending until this task is completed.
  "/session-tasks/setup-mfa",
  "/legal/(.*)",
  // Marketing and support pages must be readable before sign-in.
  "/about(.*)",
  "/mission(.*)",
  "/team",
  "/staff/activate",
  "/staff/activate/sign-up",
  "/staff/activate/sign-in",
  "/pricing(.*)",
  "/contact(.*)",
  "/help(.*)",
  // Public contact form (rate limited and validated inside the route).
  "/api/support/contact",
  // Twilio call events (the request signature is the credential).
  "/api/webhooks/twilio/video",
  // External FHIR apps: discovery and token exchange are public; reads require a bearer token.
  "/api/fhir/r4/(.*)",
  "/api/fhir/oauth/token",
  // Invited call guests have no account: single-use link plus a code sent to their phone.
  "/join/(.*)",
  "/api/public/call-guest/(.*)",
  // Expiring, revocable, rate-limited imaging share links (the unguessable token is the credential).
  "/imaging/shared/(.*)",
  "/api/imaging/shared/(.*)",
  // Uptime probe: returns no patient data.
  "/api/health",
  // Public, non-clinical navigation promotions (active ads only).
  "/api/public/promotions(.*)",
  // The emergency/CPR learning centre must be reachable without an account:
  // a bystander in an emergency has no time to sign in.
  "/emergency(.*)",
  // Public facility mini-websites and directories (hospitals, labs).
  "/hospitals(.*)",
  "/laboratories(.*)",
  "/diagnostic-centres(.*)",
  "/doctors(.*)",
  "/pharmacies(.*)",
  "/facilities(.*)",
  // Public news and podcasts (shown once the feature is switched on).
  "/news(.*)",
  "/podcasts(.*)",
  // Public facility reviews (approved patient ratings) shown on public
  // facility profiles; writes are still authenticated inside the route.
  "/api/facility-reviews(.*)",
  // Called by the payment gateway and the scheduler; both authenticate themselves (signature / bearer secret).
  "/api/payments/webhook/(.*)",
  "/api/cron/(.*)",
  // Profile photos / facility logos shown on public pages. The route itself
  // only serves image objects attached to an account (see /api/profile-images).
  "/api/profile-images/(.*)",
  // Images uploaded by admins for ads, news and podcasts; the route only serves attached images.
  "/api/site-media/(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  const forwarded = new Headers(req.headers);
  forwarded.set("x-medic-page-path", req.nextUrl.pathname);
  const next = () => NextResponse.next({ request: { headers: forwarded } });
  if (isPublicRoute(req)) return next();

  const { userId } = await auth();
  if (userId) return next();

  // API callers get a JSON 401; page visitors are redirected to sign in.
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }
  await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
    "/__clerk/:path*",
  ],
};
