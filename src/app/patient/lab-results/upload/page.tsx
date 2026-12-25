import { requirePageRole } from "@/lib/guards";
import { LabResultUpload } from "@/components/patient/lab-result-upload";

export default async function PatientLabResultUploadPage() {
  await requirePageRole("PATIENT");
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Upload laboratory report</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Enter the source values and attach the original report. Patient-entered values are not clinician-verified records.
        </p>
      </div>
      <LabResultUpload />
    </div>
  );
}
