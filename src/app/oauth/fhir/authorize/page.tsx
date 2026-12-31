import { notFound, redirect } from "next/navigation";
import { ConsentForm } from "@/components/fhir/consent-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { authorizeParams, checkAuthorizeRequest } from "@/lib/fhir/smart/authorize";
import { fhirApiEnabled } from "@/lib/fhir/smart/config";
import { requestedGroups } from "@/lib/fhir/smart/scopes";

export const metadata = { title: "Share your health record", robots: { index: false } };

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!fhirApiEnabled()) notFound();
  const user = await requireUser();
  // Repeated parameters are invalid in OAuth, so they are dropped rather than guessed at.
  const single = Object.fromEntries(Object.entries(await searchParams).filter(([, value]) => typeof value === "string"));
  const parsed = authorizeParams.safeParse(single);
  const check = parsed.success ? checkAuthorizeRequest(parsed.data) : ({ kind: "reject", message: "This request is not valid." } as const);
  if (check.kind === "redirect") redirect(check.url);

  return (
    <main className="mx-auto w-full max-w-md p-4 sm:py-12">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            {check.kind === "ok" ? `Share your health record with ${check.client.name}?` : "Cannot connect this app"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {check.kind === "reject" ? (
            <p className="text-sm text-muted-foreground">{check.message}</p>
          ) : user.role !== "PATIENT" ? (
            <p className="text-sm text-muted-foreground">Only a patient can share their own record. Sign in with your patient account.</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                You will return to <strong>{new URL(check.redirectUri).host}</strong>. The app can read, not change, your record. It may keep a copy of what it reads, even after access ends.
              </p>
              <ConsentForm request={parsed.data!} groups={requestedGroups(check.scope).map(({ key, label }) => ({ key, label }))} />
              <p className="text-xs text-muted-foreground">You can withdraw access at any time under Connected apps.</p>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
