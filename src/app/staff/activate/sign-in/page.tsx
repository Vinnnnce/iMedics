import { SignIn } from "@clerk/nextjs";
import { clerkAppearance } from "@/lib/clerk-appearance";

export default function StaffSignInPage() {
  return <div className="mx-auto max-w-md px-4 py-10"><SignIn appearance={clerkAppearance} routing="hash" signUpUrl="/staff/activate/sign-up" forceRedirectUrl="/staff/activate" /></div>;
}
