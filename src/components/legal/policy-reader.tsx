"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { useMe } from "@/lib/use-me";
import { POLICY_RELEASE } from "@/lib/legal/release";
import {
  POLICY_AUDIENCES,
  AUDIENCE_LABELS,
  policyAudienceFor,
  LEGAL_META,
  type PolicyAudience,
} from "@/lib/legal/types";
import { CookieSettingsButton } from "./cookie-preferences";

type PolicyKey = keyof typeof POLICY_RELEASE.documents;
type PolicySection = (typeof POLICY_RELEASE.documents.privacy.common)[number];

const LINKS = {
  ndpa: "https://ndpc.gov.ng/document/nigeria-data-protection-act-2023/",
  gdpr: "https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng",
} as const;

function subscribeToPopState(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function useScrollProgress() {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const update = () => {
      const max = window.document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 1);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return progress;
}

export function PolicyReader({ document }: { document: PolicyKey }) {
  const me = useMe();
  const progress = useScrollProgress();
  const [selected, setSelected] = useState<PolicyAudience | null>(null);

  const requested = useSyncExternalStore(
    subscribeToPopState,
    () => new URLSearchParams(window.location.search).get("accountType"),
    () => null,
  );

  const fromUrl = POLICY_AUDIENCES.includes(requested as PolicyAudience)
    ? (requested as PolicyAudience)
    : null;
  const audience =
    selected ?? fromUrl ?? policyAudienceFor(me as Parameters<typeof policyAudienceFor>[0]);

  const policy = POLICY_RELEASE.documents[document];
  const shown = policy.audiences.filter(
    (block) => audience === "GENERAL" || block.audience === audience,
  );

  return (
    <article className="policy-layout">
      <div
        aria-hidden="true"
        className="policy-progress"
        style={{ transform: `scaleX(${progress})` }}
      />

      <header className="space-y-4">
        <ShieldCheck aria-hidden="true" className="size-8 text-muted-foreground" />
        <h1 className="text-2xl font-semibold tracking-tight">{policy.title}</h1>
        <p className="text-sm text-muted-foreground">
          Clear information about your account, your responsibilities and your choices.
        </p>

        <div className="flex flex-wrap items-center gap-4">
          <label className="text-sm">
            Account-specific information
            <select
              aria-label="Policy account type"
              className="ml-3 max-w-full rounded-lg border border-border bg-card p-3 text-foreground"
              value={audience}
              onChange={(e) => setSelected(e.target.value as PolicyAudience)}
            >
              {POLICY_AUDIENCES.map((value) => (
                <option key={value} value={value}>
                  {AUDIENCE_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <CookieSettingsButton />
        </div>

        <nav aria-label="Legal documents" className="flex flex-wrap gap-5 text-sm">
          {Object.entries(POLICY_RELEASE.documents).map(([key, value]) => (
            <Link
              key={key}
              href={`/legal/${key}`}
              aria-current={document === key ? "page" : undefined}
              className="underline underline-offset-4"
            >
              {value.title}
            </Link>
          ))}
          {me && (
            <Link href="/legal/history" className="underline underline-offset-4">
              My policy history
            </Link>
          )}
        </nav>
      </header>

      <div className="policy-reader">
        <nav aria-label="On this page" className="policy-toc">
          <p className="font-semibold">On this page</p>
          {policy.common.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="text-muted-foreground hover:text-foreground">
              {s.heading}
            </a>
          ))}
          {shown.map((b) => (
            <a key={b.audience} href={`#${b.audience}`} className="text-muted-foreground hover:text-foreground">
              For {AUDIENCE_LABELS[b.audience]} accounts
            </a>
          ))}
          <a href="#legal-review" className="text-muted-foreground hover:text-foreground">
            Legal basis and review status
          </a>
        </nav>

        <div className="policy-text text-sm text-muted-foreground">
          {policy.common.map((s) => (
            <PolicySectionView key={s.id} section={s} />
          ))}
          {shown.map((block) => (
            <div key={block.audience} id={block.audience} className="scroll-mt-24 border-t border-border pt-6">
              {block.sections.map((s) => (
                <PolicySectionView key={s.id} section={s} />
              ))}
            </div>
          ))}
          <LegalReviewSection />
        </div>
      </div>
    </article>
  );
}

function LegalReviewSection() {
  const link = "underline underline-offset-4";
  return (
    <section id="legal-review" className="scroll-mt-24 border-t border-border pt-6">
      <h2>Legal basis and review status</h2>

      <p>
        Privacy enquiries:{" "}
        <a className={link} href={`mailto:${LEGAL_META.contactEmail}`}>
          {LEGAL_META.contactEmail}
        </a>
        .
      </p>

      <h3>Nigerian law</h3>
      <p>
        This service is designed primarily for use in Nigeria. Our policies are being reviewed against
        the{" "}
        <a className={link} href={LINKS.ndpa}>
          Nigeria Data Protection Act 2023
        </a>{" "}
        (NDPA) and the guidance of the Nigeria Data Protection Commission (NDPC). The review covers:
      </p>
      <ul className="list-inside list-disc">
        <li>Which entity is the data controller or processor, and whether it must register with the NDPC as a data controller or processor of major importance.</li>
        <li>The lawful basis for each processing purpose, and the extra conditions that apply to sensitive personal data such as health information.</li>
        <li>Your rights to be informed, to access, correct, delete, restrict and object, to data portability, and not to be subject to solely automated decisions.</li>
        <li>Written processor agreements, security safeguards, data protection impact assessments, and breach notification to the NDPC and affected people.</li>
        <li>Rules on cross-border transfers, including adequacy or other appropriate safeguards.</li>
        <li>Retention periods, and any healthcare, professional-secrecy and consumer-protection obligations that apply to the services offered.</li>
      </ul>
      <p>
        Closing your account does not automatically delete clinical records held by healthcare
        providers, because they keep those records under their own legal and professional obligations.
      </p>
    </section>
  );
}

function PolicySectionView({ section }: { section: PolicySection }) {
  return (
    <section id={section.id}>
      <h2>{section.heading}</h2>
      {section.paragraphs?.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {section.bullets && (
        <ul className="list-inside list-disc">
          {section.bullets.map((b, i) => (
            <li key={i}>{b}</li>
          ))}
        </ul>
      )}
      {section.note && <p className="rounded-lg bg-muted p-4 text-foreground">{section.note}</p>}
    </section>
  );
}
