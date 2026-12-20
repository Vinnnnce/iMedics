import { AdminMfaVerification } from "@/components/admin/admin-mfa-verification";
import { requireAdminMfaSetupPage } from "@/lib/guards";

export default async function VerifyAdminMfaPage() {
  await requireAdminMfaSetupPage();
  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 p-6">
      <h1 className="text-xl font-semibold">Verify your administrator account</h1>
      <p className="text-sm text-muted-foreground">Set up a second factor in account security if needed, then verify your identity to continue.</p>
      <AdminMfaVerification returnToAdmin />
    </main>
  );
}
