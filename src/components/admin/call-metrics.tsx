"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client";
import { formatClinicDateTime } from "@/lib/format";

interface Data {
  days: number;
  scheduled: number;
  joinSuccessRate: number | null;
  dropRate: number | null;
  waitSecondsMedian: number | null;
  waitSecondsP95: number | null;
  completionRate: number | null;
  needsReview: { appointmentId: string; paymentId: string | null; scheduledAt: string; doctor: string | null }[];
}

const percent = (value: number | null) => (value === null ? "No data" : new Intl.NumberFormat(undefined, { style: "percent" }).format(value));
const minutes = (seconds: number | null) => (seconds === null ? "No data" : `${(seconds / 60).toFixed(1)} min`);

export function CallMetrics() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<Data>("/admin/metrics/calls")
      .then((loaded) => { if (!cancelled) setData(loaded); })
      .catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load call metrics"); });
    return () => { cancelled = true; };
  }, []);

  if (error) return <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>;
  if (!data) return <div role="status" aria-label="Loading call metrics"><Skeleton className="h-48" /></div>;

  const tiles = [
    ["Scheduled calls", String(data.scheduled)],
    ["Joined on time", percent(data.joinSuccessRate)],
    ["Calls with drops", percent(data.dropRate)],
    ["Typical wait", minutes(data.waitSecondsMedian)],
    ["Longest waits (95th)", minutes(data.waitSecondsP95)],
    ["Completed", percent(data.completionRate)],
  ];

  return (
    <div className="@container space-y-4">
      <p className="text-sm text-muted-foreground">Last {data.days} days</p>
      <dl className="grid grid-cols-2 gap-3 @2xl:grid-cols-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Card className="shadow-none">
        <CardHeader><CardTitle className="text-base">Paid calls the doctor never joined</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {data.needsReview.length === 0 && <p className="text-sm text-muted-foreground">Nothing to review.</p>}
          {data.needsReview.map((item) => (
            <p key={item.appointmentId} className="text-sm">{formatClinicDateTime(new Date(item.scheduledAt))} · {item.doctor ?? "Doctor"} · payment {item.paymentId}</p>
          ))}
          {data.needsReview.length > 0 && <Link href="/admin/payments" className={buttonVariants({ variant: "outline", size: "touch" })}>Open payments</Link>}
        </CardContent>
      </Card>
    </div>
  );
}
