import { notFound } from "next/navigation";
import { Briefcase } from "lucide-react";
import { requirePageRole } from "@/lib/guards";
import { getVerifiedDoctorProfile } from "@/lib/access";
import { ServiceManager } from "@/components/doctor/service-manager";

export default async function DoctorServicesPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getVerifiedDoctorProfile(user);
  if (!doctor) notFound();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Briefcase className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Services and pricing</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Manage the services patients can book with you. Your standard consultation fee still applies to general bookings.
          </p>
        </div>
      </div>
      <ServiceManager currency={doctor.currency} />
    </div>
  );
}
