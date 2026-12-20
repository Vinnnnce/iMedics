import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { DoctorReferrals } from "@/components/doctor/doctor-referrals";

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
      <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-0">
        <h1 className="text-2xl font-bold">Referrals</h1>
        <p className="mt-2 text-sm text-muted-foreground">Complete your doctor profile before sending or receiving referrals.</p>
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
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 md:px-0">
      <header>
        <h1 className="text-2xl font-bold">Referrals</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Refer a patient to another verified doctor, or review patients colleagues have referred to you.
        </p>
      </header>
      <DoctorReferrals
        initialDirection={direction === "outgoing" ? "outgoing" : "incoming"}
        initialReferrals={{ incoming: serialize(incoming), outgoing: serialize(outgoing) }}
      />
    </div>
  );
}
