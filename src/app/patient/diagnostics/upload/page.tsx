import { requirePageRole } from "@/lib/guards";
import { DiagnosticReportUpload } from "@/components/patient/diagnostic-report-upload";

export default async function PatientDiagnosticUploadPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Upload diagnostic report</h1>
        <p className="mt-2 text-muted-foreground">
          Attach an original diagnostic or imaging report. It remains unverified until authorised clinical staff review it.
        </p>
      </div>
      <DiagnosticReportUpload />
    </div>
  );
}
