import { RevokeButton } from "@/components/fhir/revoke-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { requireRole } from "@/lib/auth";
import { requestedGroups } from "@/lib/fhir/smart/scopes";
import { formatClinicDateTime } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Connected apps" };

export default async function ConnectedAppsPage() {
  const user = await requireRole("PATIENT");
  // Unfinished approvals never gave an app anything, so they are not listed.
  const grants = await prisma.fhirGrant.findMany({
    where: { patient: { userId: user.id }, tokenHash: { not: null } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const now = new Date();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold">Connected apps</h1>
        <p className="mt-1 text-sm text-muted-foreground">Apps you have allowed to read your health record.</p>
      </div>
      {grants.length === 0 && <p className="text-sm text-muted-foreground">You have not shared your record with any app.</p>}
      <ul className="space-y-3">
        {grants.map((grant) => {
          const active = !grant.revokedAt && grant.expiresAt! > now;
          return (
            <li key={grant.id}>
              <Card>
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <p className="font-semibold">{grant.clientName} <Badge variant="outline">{grant.revokedAt ? "Removed" : active ? "Active" : "Ended"}</Badge></p>
                    <p className="text-sm text-muted-foreground">Allowed {formatClinicDateTime(grant.createdAt)}</p>
                    <p className="text-sm text-muted-foreground">{requestedGroups(grant.scopes.join(" ")).map((group) => group.label).join(" · ")}</p>
                  </div>
                  {active && <RevokeButton grantId={grant.id} appName={grant.clientName} />}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
