import { AuthLayout } from "@/components/auth/auth-layout";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { getPromotion } from "@/lib/cms/store";

export const metadata = { title: "Create your account — Medic1905" };

export default async function SignUpPage() {
  const promo = await getPromotion("SIGNUP").catch(() => null);

  return (
    <AuthLayout title="Your connected care starts here" description="Create your secure sign-in, then choose your account type." promo={promo}>
      <SignUpForm />
    </AuthLayout>
  );
}
