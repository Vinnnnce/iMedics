import { requirePageRole } from "@/lib/guards";
import { LabResultUpload } from "@/components/patient/lab-result-upload";

export default async function PatientLabResultUploadPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Upload laboratory report</h1>
        <p className="mt-2 text-muted-foreground">
          Enter the source values and attach the original report. Patient-entered values are not clinician-verified records.
        </p>
      </div>
      <LabResultUpload />
    </div>
  );
}
