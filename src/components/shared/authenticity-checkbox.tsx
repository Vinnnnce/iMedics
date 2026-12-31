"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { ATTESTATION_LABEL } from "@/lib/attestation";

export function AuthenticityCheckbox({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2 text-left text-sm">
      <Checkbox className="mt-0.5" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{ATTESTATION_LABEL}</span>
    </label>
  );
}
