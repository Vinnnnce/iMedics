import { requirePageRole } from "@/lib/guards";
import { DoctorLanguageSettings } from "@/components/discovery/language-preferences";
import { WorkspaceHeader } from "@/components/doctor/workspace-header";

export const metadata = { title: "Consultation languages — Medic1905" };

export default async function DoctorLanguagesPage() {
  await requirePageRole("DOCTOR");
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6 lg:p-8">
      <WorkspaceHeader title="Languages and availability">
          Set the languages you can use for clinical consultations. Patients can filter and are warned before booking
          when a language does not match.
      </WorkspaceHeader>
      <DoctorLanguageSettings />
    </div>
  );
}
