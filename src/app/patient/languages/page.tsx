import { requirePageRole } from "@/lib/guards";
import { PatientLanguageSettings } from "@/components/discovery/language-preferences";

export const metadata = { title: "My languages — Medic1905" };

export default async function PatientLanguagesPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6 md:px-0">
      <header>
        <h1 className="text-2xl font-bold">My languages</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose the languages you prefer for consultations. These preferences help us show suitable doctors and are
          never included in public provider information.
        </p>
      </header>
      <PatientLanguageSettings />
    </div>
  );
}
