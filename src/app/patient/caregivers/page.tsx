import { notFound } from "next/navigation";
import { requirePageRole, getPatientProfile } from "@/lib/guards";
import { formatDate } from "@/lib/format";
import { listGrantsForPatient } from "@/lib/caregiver/service";
import { SCOPE_OPTIONS, STATUS_LABEL, scopeLabel } from "@/lib/caregiver/labels";
import { ShareManager } from "@/components/caregiver/share-manager";

/** Blueprint §5: share selected records with a relative or carer, for a defined purpose and duration, and revoke. */
export default async function SharingPage() {
  const user = await requirePageRole("PATIENT");
  const patient = await getPatientProfile(user.id);
  if (!patient) notFound();
  const grants = await listGrantsForPatient(patient.id);

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Sharing and caregivers</h1>
        <p className="mt-2 text-muted-foreground">Choose who can see parts of your released health record, and end access whenever you like</p>
      </div>
      <ShareManager
        options={SCOPE_OPTIONS}
        grants={grants.map((g) => ({
          id: g.id,
          granteeEmail: g.granteeEmail,
          relationship: g.relationship,
          scopeLabels: g.scopes.map(scopeLabel),
          status: g.effectiveStatus,
          statusLabel: STATUS_LABEL[g.effectiveStatus] ?? g.effectiveStatus,
          expiresOn: formatDate(g.expiresAt),
          canRevoke: g.effectiveStatus === "PENDING" || g.effectiveStatus === "ACTIVE",
        }))}
      />
    </div>
  );
}
