import { redirect } from "next/navigation";

export default function InviteStaffPage() {
  redirect("/lab/organization?tab=staff");
}
