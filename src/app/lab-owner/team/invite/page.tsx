import { redirect } from "next/navigation";

export default function InviteTeamMemberPage() {
  redirect("/lab/organization?tab=staff");
}
