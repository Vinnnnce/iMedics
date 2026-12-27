"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { BookingPanel } from "@/components/shared/booking-panel";

/**
 * Prevents a consultation being booked in a language the patient may not
 * understand without an explicit acknowledgement. The booking panel stays
 * hidden until the patient confirms or chooses another option.
 */
export function LanguageAwareBooking({
  doctorId,
  today,
  mismatch,
  patientLanguage,
  alternativesHref,
  initialMode,
}: {
  doctorId: string;
  today: string;
  mismatch: boolean;
  patientLanguage: string | null;
  alternativesHref: string;
  initialMode?: "CHAT" | "VIDEO" | "IN_PERSON";
}) {
  const [acknowledged, setAcknowledged] = useState(!mismatch);

  if (acknowledged) return <BookingPanel doctorId={doctorId} today={today} initialMode={initialMode} />;

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-4" aria-labelledby="language-warning">
      <h2 id="language-warning" className="flex items-center gap-2 text-sm font-semibold text-amber-900">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        Language mismatch
      </h2>
      <p className="mt-2 text-sm text-amber-900">
        This doctor has not listed {patientLanguage ?? "your preferred language"} as a consultation language. Before you
        book, you can choose another doctor, update your language preferences, or continue only if you understand the
        doctor&apos;s published consultation languages.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={alternativesHref} className="rounded-full border border-amber-400 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100">
          Choose another doctor
        </Link>
        <Link href="/patient/languages" className="rounded-full border border-amber-400 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100">
          Update my languages
        </Link>
      </div>
      <label className="mt-4 flex items-start gap-2 text-sm text-amber-900">
        <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-1 h-4 w-4 rounded border-amber-500" />
        I understand the language difference and still want to continue with this doctor.
      </label>
      <p className="mt-2 text-xs text-amber-800">
        Interpreter support depends on the provider and is not guaranteed. Automated translation is not a replacement
        for qualified medical interpretation.
      </p>
    </section>
  );
}
