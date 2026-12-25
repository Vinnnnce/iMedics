import { requirePageRole } from "@/lib/guards";
import { DiagnosticReportUpload } from "@/components/patient/diagnostic-report-upload";

export default async function PatientDiagnosticUploadPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Upload diagnostic report</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Attach an original diagnostic or imaging report. It remains unverified until authorised clinical staff review it.
        </p>
      </div>
      <DiagnosticReportUpload />
    </div>
  );
}
