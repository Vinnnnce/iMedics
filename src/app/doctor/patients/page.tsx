import Link from "next/link";
import { Plus, UsersRound } from "lucide-react";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { getDoctorProfile, requirePageRole } from "@/lib/guards";
import { ageFromDob, formatDate, initials } from "@/lib/format";
import { buildClinicalWorkspaceHref } from "@/lib/clinical-workspace";

export default async function DoctorPatientsPage() {
  const user = await requirePageRole("DOCTOR");
  const doctor = await getDoctorProfile(user.id);
  if (!doctor) notFound();

  const assignments = await prisma.patientAssignment.findMany({
    where: { doctorId: doctor.id, patient: { deletedAt: null } },
    orderBy: [{ status: "asc" }, { admittedAt: "desc" }],
    take: 200,
    include: { patient: { select: { id: true, firstName: true, lastName: true, caseNumber: true, dateOfBirth: true } } },
  });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
          <h1 className="mt-1 text-2xl font-bold">My Patients</h1>
          <p className="mt-1 text-sm text-muted-foreground">Patients assigned to your care, including active and discharged records.</p>
        </div>
        <Link href="/patients/new">
          <Button className="w-full rounded-lg bg-foreground text-background sm:w-auto">
            <Plus className="h-4 w-4 mr-1" /> Add patient
          </Button>
        </Link>
      </div>

      {assignments.length === 0 && (
        <Card className="beeline-card">
          <CardContent className="flex flex-col items-center px-6 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UsersRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold">No patients yet</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Patients appear here when you accept a booking or add them yourself.
            </p>
            <Link href="/patients/new" className="mt-4">
              <Button variant="outline" className="rounded-lg">
                <Plus className="mr-2 h-4 w-4" /> Add your first patient
              </Button>
            </Link>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {assignments.map(({ patient, status, admittedAt }) => {
          const name = `${patient.firstName} ${patient.lastName}`;
          return (
            <Card key={patient.id} className="beeline-card">
              <CardContent className="flex h-full flex-col gap-5 p-4 sm:p-5">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                    {initials(name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">{name}</p>
                      <Badge variant={status === "ACTIVE" ? "secondary" : "outline"} className="rounded-lg">
                        {status === "ACTIVE" ? "Active" : "Discharged"}
                      </Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Age {ageFromDob(patient.dateOfBirth)}</span>
                      <span>Case: {patient.caseNumber}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">In your care since {formatDate(admittedAt)}</p>
                  </div>
                </div>

                <div className="mt-auto flex flex-wrap gap-2 border-t pt-4">
                  <Link href={buildClinicalWorkspaceHref(patient.id)}>
                    <Button size="sm" className="rounded-lg">
                      Open workspace
                    </Button>
                  </Link>
                  <Link href={`/patients/${patient.id}`}>
                    <Button size="sm" variant="outline" className="rounded-lg">
                      View
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
