import { SignUp } from "@clerk/nextjs";
import { clerkAppearance } from "@/lib/clerk-appearance";

export default function StaffSignUpPage() {
  return <div className="mx-auto max-w-md px-4 py-10"><SignUp appearance={clerkAppearance} routing="hash" signInUrl="/staff/activate/sign-in" forceRedirectUrl="/staff/activate" /></div>;
}
