"use client";
import { SignUp } from "@clerk/nextjs";
import { clerkAppearance } from "@/lib/clerk-appearance";

/** Clerk's prebuilt sign-up form, unchanged apart from where it is mounted. */
export function SignUpForm() {
  return (
    <div data-testid="card-signup" className="w-full min-w-0">
      <SignUp appearance={clerkAppearance} routing="hash" signInUrl="/auth/login" forceRedirectUrl="/auth/callback" />
    </div>
  );
}
