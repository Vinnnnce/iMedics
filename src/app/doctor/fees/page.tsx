import { notFound } from "next/navigation";
import { DollarSign } from "lucide-react";
import { FeeForm } from "@/components/doctor/fee-form";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";

export default async function DoctorFeesPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <DollarSign className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Fees</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Set your standard consultation fee and optional follow-up pricing. Patients cannot book you until you publish a standard fee.
          </p>
        </div>
      </div>
      <FeeForm
        initial={{
          consultationFee: doctor.consultationFee === null ? null : Number(doctor.consultationFee),
          followUpFee: doctor.followUpFee === null ? null : Number(doctor.followUpFee),
          followUpWindowDays: doctor.followUpWindowDays,
          currency: doctor.currency,
        }}
      />
    </div>
  );
}
