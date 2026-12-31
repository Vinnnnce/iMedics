import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DownloadCvButton, PortfolioSection, ShareProfileButton } from "@/components/shared/doctor-profile-extras";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LanguageAwareBooking } from "@/components/discovery/language-gate";
import { LikeButton, ReviewForm } from "@/components/shared/doctor-feedback";
import { ReportProfileButton } from "@/components/shared/report-profile-button";
import { requirePageRole } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { matchConsultationLanguage, describeDoctorLanguages } from "@/lib/discovery/languages";
import { getDoctorProfileView } from "@/lib/data/doctors";
import { clinicToday } from "@/lib/clinic-time";
import { formatDate, initials } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { formatDoctorNumber } from "@/lib/doctor-number";
import { z } from "zod";

export default async function DoctorProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  // Any signed-in role may view a verified doctor's public profile.
  const user = await requirePageRole("PATIENT", "DOCTOR", "LAB_SCIENTIST", "ADMIN");
  const parsed = z.string().uuid().safeParse((await params).id);
  if (!parsed.success) notFound();
  const requestedMode = (await searchParams).mode;
  const initialMode =
    requestedMode === "VIDEO" || requestedMode === "IN_PERSON" || requestedMode === "CHAT"
      ? requestedMode
      : "CHAT";

  const view = await getDoctorProfileView(parsed.data, user);
  if (!view) notFound();
  const { doctor, consultationLanguages, reviews, viewer, portfolio, ratingBreakdown, services } = view;
  const ratedTotal = ratingBreakdown.reduce((sum, r) => sum + r.count, 0);

  // A patient's own language preferences drive the pre-booking language check.
  // They are read only for the signed-in patient and never shown to providers.
  const languagePreferences =
    user.role === "PATIENT"
      ? await prisma.patientLanguagePreference.findMany({
          where: { patient: { userId: user.id } },
          orderBy: { rank: "asc" },
          select: { languageCode: true, rank: true, requiresInterpreter: true },
        })
      : [];
  const languageCodes = [...new Set([...languagePreferences.map((p) => p.languageCode), ...consultationLanguages.map((l) => l.languageCode)])];
  const languageNames = new Map(
    (languageCodes.length > 0
      ? await prisma.supportedLanguage.findMany({ where: { code: { in: languageCodes } }, select: { code: true, name: true } })
      : []
    ).map((l) => [l.code, l.name]),
  );
  const patientLanguages = languagePreferences.map((p) => ({
    code: p.languageCode,
    name: languageNames.get(p.languageCode),
    rank: p.rank,
    requiresInterpreter: p.requiresInterpreter,
  }));
  const doctorLanguages = consultationLanguages.map((l) => ({
    code: l.languageCode,
    name: languageNames.get(l.languageCode),
    proficiency: l.proficiency,
    verified: l.verified,
  }));
  const languageMatch = matchConsultationLanguage(patientLanguages, doctorLanguages);
  const languageMismatch = patientLanguages.length > 0 && !languageMatch.clinicallyAdequate;
  const primaryLanguage = patientLanguages.find((p) => p.rank === 0) ?? patientLanguages[0] ?? null;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 md:px-0">
      <Card className="beeline-card">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
          <Avatar className="h-20 w-20 rounded-xl">
            {doctor.avatarUrl && <AvatarImage src={doctor.avatarUrl} alt={`${doctor.name}'s photo`} className="object-cover" />}
            <AvatarFallback className="rounded-xl bg-foreground/10 text-xl font-bold">{initials(doctor.name)}</AvatarFallback>
          </Avatar>
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold">{doctor.name}</h1>
              <span className="text-xs text-muted-foreground">{formatDoctorNumber(doctor.doctorNumber)}</span>
              {doctor.specialty && <Badge variant="secondary" className="rounded-lg">{doctor.specialty}</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">{[doctor.affiliation, doctor.location].filter(Boolean).join(" — ")}</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="flex items-center gap-1">
                <Star className="h-4 w-4" /> {doctor.ratingCount > 0 ? `${doctor.ratingAvg.toFixed(1)} (${doctor.ratingCount} reviews)` : "No reviews yet"}
              </span>
              {doctor.yearsOfExperience != null && <span className="text-muted-foreground">{doctor.yearsOfExperience} years of experience</span>}
              <span className="text-muted-foreground">
                {doctor.consultationFee === null
                  ? "Fee not published yet"
                  : `${doctor.consultationFee > 0 ? formatMoney(doctor.consultationFee, doctor.currency) : "Free"} per consultation`}
                {doctor.followUpFee !== null && doctor.consultationFee !== null && doctor.followUpFee < doctor.consultationFee
                  ? ` · ${formatMoney(doctor.followUpFee, doctor.currency)} follow-up (within ${doctor.followUpWindowDays} days)`
                  : ""}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
            {user.role === "PATIENT" && <LikeButton doctorId={doctor.id} initialLiked={viewer.liked} initialCount={doctor.likeCount} />}
              <ShareProfileButton />
              <DownloadCvButton doctorId={doctor.id} />
            </div>
          </div>
        </CardContent>
      </Card>

      {(doctor.biography || doctor.education || doctor.languages.length > 0 || doctor.areasOfExpertise.length > 0) && (
        <Card className="beeline-card">
          <CardHeader>
            <CardTitle className="text-lg">About</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {doctor.biography && <p>{doctor.biography}</p>}
            {doctor.education && <p className="text-muted-foreground">Education: {doctor.education}</p>}
            {doctor.languages.length > 0 && <p className="text-muted-foreground">Languages: {doctor.languages.join(", ")}</p>}
            {doctor.areasOfExpertise.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {doctor.areasOfExpertise.map((a) => (
                  <Badge key={a} variant="outline" className="rounded-lg">{a}</Badge>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="beeline-card">
        <CardHeader>
          <CardTitle className="text-lg">Consultation languages</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {doctorLanguages.length > 0 ? (
            <ul className="space-y-1">
              {describeDoctorLanguages(doctorLanguages, doctorLanguages.length).map((line) => (
                <li key={line} className="text-muted-foreground">{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">This doctor has not published consultation languages yet.</p>
          )}
          <p className="text-xs text-muted-foreground">
            Languages are self-declared by the doctor unless marked verified. Interpreter support and translation are
            not guaranteed; automated translation does not replace qualified medical interpretation.
          </p>
        </CardContent>
      </Card>

      {services.length > 0 && (
        <Card className="beeline-card">
          <CardHeader>
            <CardTitle className="text-lg">Services and booking terms</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {services.map((service) => (
              <article key={service.id} className="rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-semibold">{service.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {service.price > 0 ? formatMoney(service.price, service.currency) : "Free"} · {service.durationMinutes} min
                  </p>
                </div>
                {service.description && <p className="mt-1 text-xs text-muted-foreground">{service.description}</p>}
                {service.includes.length > 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">Includes: {service.includes.join(", ")}</p>
                )}
                {service.cancellationTerms && (
                  <p className="mt-2 text-xs text-muted-foreground">Cancellation: {service.cancellationTerms}</p>
                )}
                {service.refundTerms && (
                  <p className="mt-1 text-xs text-muted-foreground">Refund: {service.refundTerms}</p>
                )}
              </article>
            ))}
          </CardContent>
        </Card>
      )}

      {portfolio.length > 0 && (
        <section className="space-y-3" aria-labelledby="portfolio-heading">
          <h2 id="portfolio-heading" className="text-lg font-semibold">Portfolio</h2>
          <PortfolioSection items={portfolio} />
        </section>
      )}

      {user.role !== "ADMIN" && <ReportProfileButton targetType="DOCTOR" targetId={doctor.id} />}

      {user.role === "PATIENT" && doctor.acceptingPatients && (
        <LanguageAwareBooking
          doctorId={doctor.id}
          today={clinicToday()}
          mismatch={languageMismatch}
          patientLanguage={primaryLanguage?.name ?? null}
          initialMode={initialMode}
          alternativesHref={`/patient/find-care?type=DOCTOR${primaryLanguage ? `&language=${encodeURIComponent(primaryLanguage.code)}` : ""}`}
        />
      )}
      {user.role === "PATIENT" && viewer.canReview && <ReviewForm doctorId={doctor.id} />}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Reviews</h2>
        {ratedTotal > 0 && (
          <Card className="beeline-card">
            <CardContent className="space-y-1.5 p-4" aria-label="Rating breakdown">
              {ratingBreakdown.map((r) => (
                <div key={r.stars} className="flex items-center gap-2 text-xs">
                  <span className="w-8 shrink-0">{r.stars} ★</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-foreground" style={{ width: `${(r.count / ratedTotal) * 100}%` }} />
                  </div>
                  <span className="w-8 shrink-0 text-right text-muted-foreground">{r.count}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
        {reviews.length === 0 && <p className="text-sm text-muted-foreground">No reviews yet.</p>}
        {reviews.map((r) => (
          <Card key={r.id} className="beeline-card">
            <CardContent className="space-y-1 p-4 text-sm">
              <div className="flex items-center justify-between">
                <p className="font-medium">{r.author}</p>
                <span className="flex items-center gap-1 text-xs">
                  <Star className="h-3 w-3 fill-current" /> {r.rating}/5
                </span>
              </div>
              {r.comment && <p className="text-muted-foreground">{r.comment}</p>}
              <p className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
