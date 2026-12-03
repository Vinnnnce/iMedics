import { AuthLayout } from "@/components/auth/auth-layout";
import { SignInForm } from "@/components/auth/sign-in-form";
import { getPromotion } from "@/lib/cms/store";

export const metadata = { title: "Log in — Medic1905" };

export default async function LoginPage() {
  const promo = await getPromotion("LOGIN").catch(() => null);

  return (
    <AuthLayout title="Welcome back" description="Sign in to your connected healthcare workspace." promo={promo}>
      <SignInForm />
    </AuthLayout>
  );
}
