import { Siren } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

/** Shown wherever a patient might wait for an online appointment instead of seeking urgent help. */
export function UrgentCareNotice() {
  return (
    <Alert>
      <Siren aria-hidden="true" />
      <AlertDescription>
        Online consultations are not for emergencies. For chest pain, trouble breathing, heavy bleeding, a seizure or loss of consciousness, call{" "}
        <a href="tel:112" className="font-semibold underline">112</a> (national) or{" "}
        <a href="tel:767" className="font-semibold underline">767</a> (Lagos), or go to the nearest hospital now.
      </AlertDescription>
    </Alert>
  );
}
