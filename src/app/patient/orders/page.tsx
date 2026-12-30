import Link from "next/link";
import { Download, FlaskConical, ScanLine } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { facilityServicesEnabled } from "@/lib/availability";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/guards";
import { formatDate } from "@/lib/format";
import { LIFECYCLE_STAGES, PATIENT_STAGE_LABEL, lifecycleIndex, lifecycleStage, orderLifecycle } from "@/lib/investigations/lifecycle";

/**
 * Patient order tracker (blueprint §5: "see appointment, order, specimen/study, result and prescription
 * status in understandable language"). Only submitted orders are shown, and only patient-safe fields are
 * selected: no clinical indication, clinical notes or internal workflow detail ever leaves the server.
 */
export default async function PatientOrdersPage() {
  const user = await requirePageRole("PATIENT");

  const orders = await prisma.investigation_orders.findMany({
    where: { patients: { userId: user.id, deletedAt: null }, status: { not: "DRAFT" } },
    orderBy: { created_at: "desc" },
    take: 50,
    select: {
      id: true,
      order_number: true,
      domain: true,
      status: true,
      created_at: true,
      investigation_order_items: {
        orderBy: { created_at: "asc" },
        select: {
          id: true,
          name_snapshot: true,
          status: true,
          performing_facility_id: true,
          scheduled_at: true,
          lab_staff_profiles: { select: { laboratoryName: true } },
        },
      },
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-4 sm:p-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Orders</h1>
        <p className="mt-2 text-muted-foreground">Laboratory and diagnostic tests your doctors have requested, and where each one stands</p>
      </div>

      {!facilityServicesEnabled() && (
        <p className="rounded-xl border border-border/80 bg-muted/40 p-4 text-sm text-muted-foreground">
          Booking tests with a facility is coming soon. For now, download your request form, use any provider, then upload the result under{" "}
          <Link href="/patient/results" className="font-medium underline underline-offset-4">Results &amp; reports</Link>.
        </p>
      )}

      {orders.length === 0 && <p className="rounded-3xl border border-dashed p-6 text-sm text-muted-foreground">You have no test orders yet.</p>}

      {orders.map((order) => {
        const itemStatuses = order.investigation_order_items.map((i) => i.status);
        const outcome = order.status === "CANCELLED" ? "CANCELLED" : orderLifecycle(itemStatuses);
        const Icon = order.domain === "LABORATORY" ? FlaskConical : ScanLine;
        return (
          <Card key={order.id} className="rounded-3xl border-border/80 shadow-none">
            <CardContent className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {order.order_number}
                  <span className="font-normal text-muted-foreground">— {formatDate(order.created_at)}</span>
                </p>
                <Badge variant={outcome === "RELEASED" || outcome === "CLOSED" ? "secondary" : "outline"} className="rounded-lg">
                  {PATIENT_STAGE_LABEL[outcome]}
                </Badge>
              </div>
              {outcome !== "CANCELLED" && order.investigation_order_items.some((i) => !i.performing_facility_id && i.status !== "CANCELLED") && (
                <a href={`/api/patient/orders/${order.id}/request-form`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <Download className="mr-1 h-4 w-4" aria-hidden="true" />Download request form
                </a>
              )}
              {order.investigation_order_items.map((item) => {
                const stage = lifecycleStage(item.status);
                const position = lifecycleIndex(stage);
                return (
                  <div key={item.id} className="space-y-1 border-b border-border/60 pb-3 text-sm last:border-0 last:pb-0">
                    <p className="font-medium">{item.name_snapshot}</p>
                    <p className="text-xs text-muted-foreground">
                      {PATIENT_STAGE_LABEL[stage]}
                      {item.lab_staff_profiles?.laboratoryName ? ` · ${item.lab_staff_profiles.laboratoryName}` : ""}
                      {item.scheduled_at ? ` · ${formatDate(item.scheduled_at)}` : ""}
                    </p>
                    {position >= 0 && (
                      <div
                        role="progressbar"
                        aria-label={`${item.name_snapshot} progress`}
                        aria-valuemin={1}
                        aria-valuemax={LIFECYCLE_STAGES.length}
                        aria-valuenow={position + 1}
                        aria-valuetext={PATIENT_STAGE_LABEL[stage]}
                        className="flex gap-1"
                      >
                        {LIFECYCLE_STAGES.map((s, i) => (
                          <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= position ? "bg-primary" : "bg-muted"}`} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
