import { StaffActivation } from "@/components/shared/staff-activation";
import { POLICY_RELEASE } from "@/lib/legal/release";

export const metadata = { title: "Activate staff access — Medic1905" };

export default function StaffActivationPage() {
  return <StaffActivation policyVersion={POLICY_RELEASE.version} />;
}
