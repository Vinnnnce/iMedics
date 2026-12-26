import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { DoctorReferrals } from "@/components/doctor/doctor-referrals";
import { Share2 } from "lucide-react";

export const metadata = { title: "Referrals — Medic1905" };

const referralSelect = {
  id: true,
  status: true,
  note: true,
  responseNote: true,
  createdAt: true,
  handledAt: true,
  patient: { select: { id: true, caseNumber: true, firstName: true, lastName: true } },
  case: { select: { id: true, caseNumber: true } },
  fromDoctor: { select: { id: true, specialty: true, user: { select: { name: true } } } },
  toDoctor: { select: { id: true, specialty: true, user: { select: { name: true } } } },
} as const;

/**
 * Doctor referral workspace. Only referrals addressed to, or sent by, the signed-in doctor are
 * loaded; the client never receives another clinician's referral list.
 */
export default async function DoctorReferralsPage({ searchParams }: { searchParams: Promise<{ direction?: string }> }) {
  const user = await requirePageRole("DOCTOR");
  const { direction } = await searchParams;
  const doctor = await prisma.doctorProfile.findUnique({ where: { userId: user.id }, select: { id: true } });

  if (!doctor) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Referrals</h1>
          <p className="mt-2 text-sm text-muted-foreground">Complete your doctor profile before sending or receiving referrals.</p>
        </div>
      </div>
    );
  }

  const [incoming, outgoing] = await Promise.all([
    prisma.doctorReferral.findMany({
      where: { toDoctorId: doctor.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: referralSelect,
    }),
    prisma.doctorReferral.findMany({
      where: { fromDoctorId: doctor.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: referralSelect,
    }),
  ]);

  const serialize = (rows: typeof incoming) =>
    rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      handledAt: row.handledAt ? row.handledAt.toISOString() : null,
    }));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Share2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">Referrals</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Refer a patient to another verified doctor, or review patients colleagues have referred to you.
          </p>
        </div>
      </header>
      <DoctorReferrals
        initialDirection={direction === "outgoing" ? "outgoing" : "incoming"}
        initialReferrals={{ incoming: serialize(incoming), outgoing: serialize(outgoing) }}
      />
    </div>
  );
}
