"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { defaultPromotion, type Promotion, type PromoSlot } from "@/lib/cms/promotions";
import { trackPromotion } from "@/lib/cms/track";

const DISMISS_KEY = "medic1905.sidebar-promo.dismissed";

/**
 * A single, dismissible promotional card in the application sidebar. It is
 * deliberately kept out of clinical screens' content flow and never receives
 * patient data — only the viewer's broad role decides which slot is requested.
 */
export function SidebarPromo({ slot }: { slot: PromoSlot }) {
  const [promotion, setPromotion] = useState<Promotion | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/public/promotions?slot=${slot}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { promotion?: Promotion } | null) => {
        if (cancelled) return;
        try {
          if (window.sessionStorage.getItem(`${DISMISS_KEY}.${slot}`) === "1") setDismissed(true);
        } catch {
          // Storage may be blocked; the card stays visible for this view.
        }
        if (data?.promotion) setPromotion(data.promotion);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [slot]);

  const promo = promotion ?? defaultPromotion(slot);
  if (dismissed || !promo.title) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(`${DISMISS_KEY}.${slot}`, "1");
    } catch {
      // Storage may be unavailable in private mode; dismissal still applies for this view.
    }
  };

  return (
    <section aria-label="Announcement" className="relative mt-3 rounded-2xl border border-border bg-muted/40 p-3">
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss announcement"
        className="absolute right-1.5 top-1.5 rounded-full p-1 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {promo.house ? "From Medic1905" : "Sponsored"}
      </p>
      <p className="mt-1 pr-4 text-sm font-semibold leading-snug">{promo.title}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{promo.content}</p>
      {promo.href && (
        <Link
          href={promo.href}
          onClick={() => trackPromotion(promo, "CLICK")}
          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          {promo.ctaLabel}
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
