"use client";
import { SignIn } from "@clerk/nextjs";
import { clerkAppearance } from "@/lib/clerk-appearance";

/** Clerk's prebuilt sign-in form, unchanged apart from where it is mounted. */
export function SignInForm() {
  return (
    <div data-testid="card-signin" className="w-full min-w-0">
      <SignIn appearance={clerkAppearance} routing="hash" signUpUrl="/auth/signup" forceRedirectUrl="/auth/callback" />
    </div>
  );
}
