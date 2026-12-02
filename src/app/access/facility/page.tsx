import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { loadMembershipOverview, primaryDenial, type MembershipDenialCode, type MembershipState } from "@/lib/facility-membership";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { FacilitySwitcher } from "@/components/facility/facility-switcher";

export const metadata = { title: "Facility access — Medic1905" };
export const dynamic = "force-dynamic";

const HEADLINE: Record<MembershipDenialCode, string> = {
  NO_MEMBERSHIP: "You are not linked to a facility yet",
  INVITATION_PENDING: "You have a pending facility invitation",
  MEMBERSHIP_ON_LEAVE: "Your staff account is on leave",
  MEMBERSHIP_SUSPENDED: "Your facility access is suspended",
  MEMBERSHIP_REVOKED: "Your facility access has been withdrawn",
  MEMBERSHIP_OUTSIDE_PERIOD: "Your facility access is outside its valid period",
  MEMBERSHIP_ARCHIVED: "You are not linked to a facility yet",
  NOT_MEMBER_OF_FACILITY: "You are not linked to that facility",
  FACILITY_SELECTION_REQUIRED: "Choose a facility to continue",
  ACCOUNT_INACTIVE: "Your account is not active",
};

const NEXT_STEP: Partial<Record<MembershipDenialCode, string>> = {
  NO_MEMBERSHIP: "Ask your facility administrator to invite the e-mail address on this account, or register a facility account if you are setting up a new organisation.",
  INVITATION_PENDING: "Open the invitation link in the e-mail you received and accept it while signed in with the invited address. Invitations are single-use and expire; ask the administrator to resend one if the link no longer works.",
  MEMBERSHIP_ON_LEAVE: "Contact your facility administrator to be returned to active duty.",
  MEMBERSHIP_SUSPENDED: "Contact your facility administrator to review your access.",
  MEMBERSHIP_REVOKED: "Contact your facility administrator if you believe this is a mistake.",
  MEMBERSHIP_OUTSIDE_PERIOD: "Your access has a start or end date. Ask your facility administrator to update it.",
};

const STATE_LABEL: Record<MembershipState, string> = {
  INVITED: "Invitation pending", ACTIVE: "Active", ON_LEAVE: "On leave", SUSPENDED: "Suspended",
  REVOKED: "Access withdrawn", EXPIRED: "Outside access period", ARCHIVED: "Ended",
};

/**
 * Recovery screen for a signed-in user who has no usable facility membership (or several, with none chosen).
 * It shows only the viewer's own memberships and invitation names, never another facility's data.
 */
export default async function FacilityAccessPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login?redirect=%2Faccess%2Ffacility");
  const overview = await loadMembershipOverview(user);
  const reason = primaryDenial(overview);
  const hasChoice = overview.active.length > 0;
  const visibleBlocked = overview.blocked.filter((m) => m.state !== "ARCHIVED");

  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-10" data-testid="page-facility-access">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{HEADLINE[reason]}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasChoice ? (
            <>
              <p className="text-sm text-muted-foreground">You belong to more than one facility. Pick the one you want to work in; you can switch at any time.</p>
              <FacilitySwitcher facilities={overview.active.map((m) => ({ facilityId: m.facilityId, facilityName: m.facilityName, facilityRole: m.facilityRole }))} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{NEXT_STEP[reason]}</p>
          )}

          {overview.pendingInvitations.length > 0 && (
            <section aria-label="Pending invitations" className="space-y-2">
              <h2 className="text-sm font-semibold">Invitations waiting for you</h2>
              <ul className="space-y-2">
                {overview.pendingInvitations.map((invitation) => (
                  <li key={invitation.staffId} className="rounded-lg border border-border p-3 text-sm">
                    <p className="font-medium">{invitation.facilityName}</p>
                    <p className="text-xs capitalize text-muted-foreground">
                      {invitation.facilityRole.toLowerCase().replace(/_/g, " ")}
                      {invitation.expiresAt ? ` · expires ${invitation.expiresAt.toISOString().slice(0, 10)}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">For your security the invitation link is only sent to your e-mail.</p>
            </section>
          )}

          {visibleBlocked.length > 0 && (
            <section aria-label="Other memberships" className="space-y-2">
              <h2 className="text-sm font-semibold">Your other facility memberships</h2>
              <ul className="space-y-2">
                {visibleBlocked.map((m) => (
                  <li key={m.staffId} className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                    <span className="font-medium">{m.facilityName}</span>
                    <span className="text-xs text-muted-foreground">{STATE_LABEL[m.state]}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex flex-wrap gap-2">
            <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>Back to my dashboard</Link>
            <Link href="/help" className={buttonVariants({ variant: "ghost", size: "sm" })}>Get help</Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
