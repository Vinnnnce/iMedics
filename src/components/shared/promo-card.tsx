import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Promotion } from "@/lib/cms/promotions";

/**
 * Presentational promotional card used by the header mega menus, the
 * authentication screens and dashboard sidebars. The destination has already
 * been validated by the loader; this component never fetches anything.
 */
export function PromoCard({
  promotion,
  variant = "panel",
  className,
}: {
  promotion: Promotion;
  variant?: "panel" | "compact" | "auth";
  className?: string;
}) {
  const inner = (
    <>
      {promotion.imageUrl && (
        <span className={cn("block overflow-hidden bg-muted", variant === "compact" ? "h-20" : "h-32")}>
          {/* A plain img keeps this usable from server and client components alike. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={promotion.imageUrl}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
          />
        </span>
      )}
      <span className={cn("block", variant === "compact" ? "p-3" : "p-4")}>
        <span className="flex items-center justify-between gap-2">
          {promotion.label && (
            <span className="inline-flex rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {promotion.label}
            </span>
          )}
          {promotion.house && (
            <span className="text-[10px] text-muted-foreground">Medic1905</span>
          )}
        </span>
        <span className={cn("mt-2 block font-semibold leading-snug", variant === "compact" ? "text-sm" : "text-base")}>
          {promotion.title}
        </span>
        <span className={cn("mt-1 block text-muted-foreground", variant === "compact" ? "text-xs line-clamp-2" : "text-xs leading-relaxed")}>
          {promotion.content}
        </span>
        <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-foreground">
          {promotion.ctaLabel}
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </span>
      </span>
    </>
  );

  const classes = cn(
    "group block overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    variant === "auth" && "rounded-2xl",
    variant === "compact" && "rounded-lg",
    className,
  );

  if (!promotion.href) return <div className={classes}>{inner}</div>;
  return (
    <Link
      href={promotion.href}
      className={classes}
      data-promo-id={promotion.id ?? undefined}
      data-promo-slot={promotion.slot}
    >
      {inner}
    </Link>
  );
}
