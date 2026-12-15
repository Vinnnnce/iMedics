import Link from "next/link";
import { Stethoscope } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { formatDate } from "@/lib/format";

/** The doctors who currently care for, or have previously cared for, the signed-in patient. */
export default async function MyDoctorPage() {
  const user = await requirePageRole("PATIENT");

  const assignments = await prisma.patientAssignment.findMany({
    where: { patient: { userId: user.id, deletedAt: null } },
    orderBy: [{ status: "asc" }, { admittedAt: "desc" }],
    take: 50,
    select: {
      id: true,
      status: true,
      admittedAt: true,
      dischargedAt: true,
      doctor: { select: { specialty: true, affiliation: true, user: { select: { name: true } } } },
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">My doctor</h1>
        <p className="mt-1 text-sm text-muted-foreground">Doctors involved in your care</p>
      </div>

      {assignments.length === 0 && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">No doctor is linked to your care yet.</p>
          <Link href="/doctors" className={cn(buttonVariants({ variant: "outline" }), "rounded-xl")}>Find a doctor</Link>
        </div>
      )}

      {assignments.map((a) => (
        <Card key={a.id} className="beeline-card">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <Stethoscope className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{a.doctor.user.name}</p>
              <p className="text-xs text-muted-foreground">
                {[a.doctor.specialty, a.doctor.affiliation].filter(Boolean).join(" · ") || "Doctor"}
                {` · since ${formatDate(a.admittedAt)}`}
                {a.dischargedAt ? ` · until ${formatDate(a.dischargedAt)}` : ""}
              </p>
            </div>
            <Badge variant={a.status === "ACTIVE" ? "secondary" : "outline"} className="rounded-lg">
              {a.status === "ACTIVE" ? "Current" : "Previous"}
            </Badge>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
