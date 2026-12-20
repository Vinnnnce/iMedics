import { requirePageRole } from "@/lib/guards";
import { DoctorLanguageSettings } from "@/components/discovery/language-preferences";

export const metadata = { title: "Consultation languages — Medic1905" };

export default async function DoctorLanguagesPage() {
  await requirePageRole("DOCTOR");
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6 md:px-0">
      <header>
        <h1 className="text-2xl font-bold">Languages and availability</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set the languages you can use for clinical consultations. Patients can filter and are warned before booking
          when a language does not match.
        </p>
      </header>
      <DoctorLanguageSettings />
    </div>
  );
}
