import type { ReactNode } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { facilityServicesEnabled } from "@/lib/availability";

/** Layout for facility-only public routes: shows COMING SOON until facility services open. */
export default function FacilityServicesGate({ children }: { children: ReactNode }) {
  if (facilityServicesEnabled()) return children;
  return (
    <main className="mx-auto flex min-h-[50vh] max-w-xl flex-col items-center justify-center gap-3 px-4 text-center">
      <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Building2 className="h-6 w-6" />
      </span>
      <h1 className="text-2xl font-bold">Facility services are coming soon</h1>
      <p className="text-sm text-muted-foreground">You can book an online consultation with a doctor today.</p>
      <Link href="/doctors" className="text-sm font-medium underline underline-offset-4">Find a doctor</Link>
    </main>
  );
}
