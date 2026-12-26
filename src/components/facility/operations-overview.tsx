import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { clinicInstant, clinicToday } from "@/lib/clinic-time";
import { facilityBookingVisible } from "@/lib/facilities";
import type { FacilityPermission } from "@/lib/facility-staff";
import type { FacilityNavigationKind } from "@/lib/facility-navigation";
import { formatClinicDateTime } from "@/lib/format";

type Metric = { label: string; value: number | string | null; note: string };
type Panel = { title: string; description: string; href: string; link: string; rows: { label: string; value: number | string | null }[] };

const available = (permission: boolean, query: () => Promise<number>) => permission ? query() : Promise.resolve(null);

export async function OperationsOverview({ facilityId, kind, permissions }: {
  facilityId: string;
  kind: FacilityNavigationKind;
  permissions: readonly FacilityPermission[];
}) {
  const can = (permission: FacilityPermission) => permissions.includes(permission);
  const today = clinicToday();
  const start = clinicInstant(today, 0);
  const end = clinicInstant(today, 24 * 60);
  let title: string;
  let metrics: Metric[];
  let panels: Panel[];

  if (kind === "HOSPITAL") {
    const [bookings, waiting, occupied, beds, referrals, tasks, bookingRows] = await Promise.all([
      available(can("MANAGE_BOOKINGS"), () => prisma.facilityBooking.count({ where: { AND: [{ service: { facilityId }, preferredAt: { gte: start, lt: end }, status: { not: "CANCELLED" } }, facilityBookingVisible] } })),
      available(can("VIEW_ANALYTICS") && can("MANAGE_ENCOUNTERS"), () => prisma.encounter.count({ where: { facilityId, closedAt: null, status: "AWAITING_TRIAGE" } })),
      available(can("VIEW_ANALYTICS") && can("MANAGE_ENCOUNTERS"), () => prisma.bed.count({ where: { facilityId, status: "OCCUPIED" } })),
      available(can("VIEW_ANALYTICS") && can("MANAGE_ENCOUNTERS"), () => prisma.bed.count({ where: { facilityId } })),
      available(can("MANAGE_REFERRALS"), () => prisma.facilityReferral.count({ where: { facilityId, status: "PENDING" } })),
      available(can("VIEW_ANALYTICS") && can("VIEW_PATIENT_DOCUMENTS"), () => prisma.nursingTask.count({ where: { facilityId, status: "DUE" } })),
      can("MANAGE_BOOKINGS") ? prisma.facilityBooking.findMany({
        where: { AND: [{ service: { facilityId }, preferredAt: { gte: start, lt: end }, status: { in: ["REQUESTED", "CONFIRMED"] } }, facilityBookingVisible] },
        orderBy: { preferredAt: "asc" }, take: 4,
        select: { id: true, serviceName: true, preferredAt: true, patient: { select: { firstName: true, lastName: true } } },
      }) : Promise.resolve([]),
    ]);
    title = "Hospital overview";
    metrics = [
      { label: "Appointments today", value: bookings, note: "Visible service bookings" },
      { label: "Bed occupancy", value: occupied === null || beds === null ? null : `${occupied} / ${beds}`, note: "Occupied / registered beds" },
      { label: "Pending referrals", value: referrals, note: "Referral inbox" },
      { label: "Awaiting triage", value: waiting, note: "Open encounters" },
    ];
    panels = [
      { title: "Appointment & triage queue", description: "Up to four open service bookings today", href: "/lab/bookings", link: "View appointments", rows: bookingRows.length ? bookingRows.map((booking) => ({ label: `${booking.patient.firstName} ${booking.patient.lastName} · ${booking.serviceName}`, value: formatClinicDateTime(booking.preferredAt) })) : [{ label: "Appointments today", value: bookings }, { label: "Awaiting triage", value: waiting }] },
      { title: "Handover & follow-up", description: "Keep care moving between teams", href: "/lab/nursing", link: "Open nursing workspace", rows: [{ label: "Nursing tasks due", value: tasks }] },
      { title: "Bed occupancy", description: "Registered beds at your facility", href: "/lab/wards", link: "Manage beds", rows: [{ label: "Occupied", value: occupied }, { label: "Total beds", value: beds }] },
      { title: "Pending referrals", description: "Referrals sent to your facility", href: "/lab/referrals", link: "Open referral inbox", rows: [{ label: "Pending", value: referrals }] },
    ];
  } else if (kind === "LABORATORY") {
    const orderAccess = can("PROCESS_ORDERS");
    const [received, processing, authorization, priority, collection, qc, orderRows] = await Promise.all([
      available(orderAccess, () => prisma.specimen.count({ where: { facilityId, receivedAt: { gte: start, lt: end } } })),
      available(orderAccess, () => prisma.labOrder.count({ where: { performingFacilityId: facilityId, status: "IN_PROGRESS" } })),
      available(orderAccess, () => prisma.labOrder.count({ where: { performingFacilityId: facilityId, status: "AWAITING_VERIFICATION" } })),
      available(orderAccess, () => prisma.labOrder.count({ where: { performingFacilityId: facilityId, priority: { in: ["URGENT", "STAT"] }, status: { in: ["ORDERED", "ACCEPTED", "SPECIMEN_PENDING", "SPECIMEN_REJECTED", "IN_PROGRESS", "AWAITING_VERIFICATION"] } } })),
      available(orderAccess, () => prisma.specimen.count({ where: { facilityId, status: "PENDING_COLLECTION" } })),
      available(can("ENTER_RESULTS"), () => prisma.labQualityControlRun.count({ where: { facilityId, result: { in: ["FAIL", "WARNING"] }, performedAt: { gte: start, lt: end } } })),
      orderAccess ? prisma.labOrder.findMany({
        where: { status: { in: ["ORDERED", "IN_PROGRESS"] }, OR: [{ performingFacilityId: facilityId }, { performingFacilityId: null, status: "ORDERED" }] },
        orderBy: [{ priority: "desc" }, { createdAt: "asc" }], take: 4,
        select: { id: true, panelType: true, status: true, priority: true, patient: { select: { firstName: true, lastName: true } }, items: { select: { labTest: { select: { name: true } } } } },
      }) : Promise.resolve([]),
    ]);
    title = "Laboratory overview";
    metrics = [
      { label: "Samples received", value: received, note: "Received today" },
      { label: "Tests in process", value: processing, note: "Facility-assigned orders" },
      { label: "Awaiting verification", value: authorization, note: "Orders ready for review" },
      { label: "Priority orders", value: priority, note: "Open urgent and STAT orders" },
    ];
    panels = [
      { title: "Test order queue", description: "Up to four open orders, including claimable unassigned orders", href: "/lab/orders", link: "View all orders", rows: orderRows.length ? orderRows.map((order) => ({ label: `${order.patient.firstName} ${order.patient.lastName} · ${order.items.map((item) => item.labTest.name).join(", ") || order.panelType || "Lab order"}`, value: `${order.priority} · ${order.status.replace(/_/g, " ")}` })) : [{ label: "In progress", value: processing }, { label: "Awaiting verification", value: authorization }] },
      { title: "Quality control", description: "Recorded control runs today", href: "/lab/lab-equipment", link: "Open QC log", rows: [{ label: "Warning or failed runs", value: qc }] },
      { title: "Specimen flow", description: "Track samples through the laboratory", href: "/lab/specimens", link: "View specimens", rows: [{ label: "Awaiting collection", value: collection }, { label: "Received today", value: received }] },
      { title: "Priority & alerts", description: "Time-sensitive work for your team", href: "/lab/orders", link: "Review orders", rows: [{ label: "Open priority orders", value: priority }] },
    ];
  } else if (kind === "DIAGNOSTIC_CENTRE") {
    const [bookings, completed, reports, equipment, maintenance, bookingRows] = await Promise.all([
      available(can("MANAGE_BOOKINGS"), () => prisma.facilityBooking.count({ where: { AND: [{ service: { facilityId }, preferredAt: { gte: start, lt: end }, status: { not: "CANCELLED" } }, facilityBookingVisible] } })),
      available(can("MANAGE_BOOKINGS"), () => prisma.facilityBooking.count({ where: { AND: [{ service: { facilityId }, preferredAt: { gte: start, lt: end }, status: "COMPLETED" }, facilityBookingVisible] } })),
      available(can("ENTER_RESULTS"), () => prisma.diagnosticReport.count({ where: { facilityId, status: { in: ["DRAFT", "AWAITING_VERIFICATION"] } } })),
      available(can("ENTER_RESULTS"), () => prisma.labEquipment.count({ where: { facilityId, status: "OPERATIONAL" } })),
      available(can("ENTER_RESULTS"), () => prisma.labEquipment.count({ where: { facilityId, status: { in: ["MAINTENANCE", "OUT_OF_SERVICE"] } } })),
      can("MANAGE_BOOKINGS") ? prisma.facilityBooking.findMany({
        where: { AND: [{ service: { facilityId }, preferredAt: { gte: start, lt: end }, status: { in: ["REQUESTED", "CONFIRMED"] } }, facilityBookingVisible] },
        orderBy: { preferredAt: "asc" }, take: 4,
        select: { id: true, serviceName: true, preferredAt: true, patient: { select: { firstName: true, lastName: true } } },
      }) : Promise.resolve([]),
    ]);
    title = "Diagnostic centre overview";
    metrics = [
      { label: "Bookings today", value: bookings, note: "Visible service bookings" },
      { label: "Completed bookings", value: completed, note: "Scheduled today" },
      { label: "Pending reports", value: reports, note: "Draft or awaiting verification" },
      { label: "Operational equipment", value: equipment, note: "Registered equipment" },
    ];
    panels = [
      { title: "Imaging worklist", description: "Up to four service bookings today", href: "/lab/examinations", link: "View examinations", rows: bookingRows.length ? bookingRows.map((booking) => ({ label: `${booking.patient.firstName} ${booking.patient.lastName} · ${booking.serviceName}`, value: formatClinicDateTime(booking.preferredAt) })) : [{ label: "Bookings today", value: bookings }, { label: "Completed today", value: completed }] },
      { title: "Reporting queue", description: "Drafts and reports awaiting verification", href: "/lab/examinations", link: "Open reporting queue", rows: [{ label: "Pending reports", value: reports }] },
      { title: "Equipment status", description: "Registered equipment", href: "/lab/organization", link: "Facility settings", rows: [{ label: "Operational", value: equipment }, { label: "Maintenance or out of service", value: maintenance }] },
      { title: "Needs attention", description: "Review outstanding work", href: "/lab/examinations", link: "Review reports", rows: [{ label: "Reports awaiting completion", value: reports }] },
    ];
  } else {
    const review = can("REVIEW_MEDICATIONS");
    const stock = review || can("MANAGE_FORMULARY");
    const now = new Date();
    const in90Days = new Date(now.getTime() + 90 * 86_400_000);
    const [pending, verified, dispensed, expiring, expired, fulfilmentRows] = await Promise.all([
      available(review, () => prisma.prescriptionFulfilment.count({ where: { facilityId, status: { in: ["REQUESTED", "VERIFIED", "PARTIALLY_DISPENSED"] } } })),
      available(review, () => prisma.prescriptionFulfilment.count({ where: { facilityId, status: "VERIFIED" } })),
      available(review, () => prisma.prescriptionDispense.count({ where: { facilityId, dispensedAt: { gte: start, lt: end } } })),
      available(stock, () => prisma.pharmacyStockBatch.count({ where: { facilityId, quantity: { gt: 0 }, expiresAt: { gt: now, lte: in90Days } } })),
      available(stock, () => prisma.pharmacyStockBatch.count({ where: { facilityId, quantity: { gt: 0 }, expiresAt: { lte: now } } })),
      review ? prisma.prescriptionFulfilment.findMany({
        where: { facilityId, status: { in: ["REQUESTED", "VERIFIED", "PARTIALLY_DISPENSED"] } },
        orderBy: { requestedAt: "asc" }, take: 4,
        select: { id: true, status: true, patient: { select: { firstName: true, lastName: true } }, items: { select: { drugName: true } } },
      }) : Promise.resolve([]),
    ]);
    title = "Pharmacy overview";
    metrics = [
      { label: "Open prescriptions", value: pending, note: "Requests awaiting completion" },
      { label: "Verified requests", value: verified, note: "Awaiting further dispensing" },
      { label: "Expiring batches", value: expiring, note: "Within 90 days" },
      { label: "Dispensing events", value: dispensed, note: "Recorded today" },
    ];
    panels = [
      { title: "Prescription fulfilment", description: "Up to four open patient requests", href: "/lab/pharmacy/dispensing", link: "View dispensing queue", rows: fulfilmentRows.length ? fulfilmentRows.map((request) => ({ label: `${request.patient.firstName} ${request.patient.lastName} · ${request.items.map((item) => item.drugName).join(", ") || "Prescription"}`, value: request.status.replace(/_/g, " ") })) : [{ label: "Open requests", value: pending }, { label: "Verified", value: verified }] },
      { title: "Dispensing activity", description: "Dispensing events recorded today", href: "/lab/pharmacy/dispensing", link: "Open dispensing", rows: [{ label: "Events today", value: dispensed }] },
      { title: "Stock & expiry", description: "Batches with stock remaining", href: "/lab/inventory-insights", link: "View inventory", rows: [{ label: "Expiring within 90 days", value: expiring }, { label: "Expired", value: expired }] },
      { title: "Needs attention", description: "Review outstanding work and stock", href: "/lab/pharmacy/dispensing", link: "Review requests", rows: [{ label: "Open requests", value: pending }, { label: "Expired batches", value: expired }] },
    ];
  }

  return (
    <section aria-label={title} className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">Your facility at a glance</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{metric.label}</p>
            <p className="mt-2 text-2xl font-semibold">{metric.value ?? "—"}</p>
            <p className="mt-2 text-xs text-muted-foreground">{metric.value === null ? "Permission required" : metric.note}</p>
          </div>
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]">
        {[panels.slice(0, 2), panels.slice(2)].map((column, index) => (
          <div key={index} className="space-y-4">
            {column.map((panel) => (
              <section key={panel.title} className="rounded-xl border bg-card p-4">
                <h3 className="text-base font-semibold">{panel.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{panel.description}</p>
                <ul className="mt-3 divide-y">
                  {panel.rows.map((row) => (
                    <li key={row.label} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <span>{row.label}</span>
                      <span className="text-muted-foreground">{row.value ?? "Permission required"}</span>
                    </li>
                  ))}
                </ul>
                <Link href={panel.href} className="mt-2 inline-block text-xs font-medium underline-offset-4 hover:underline">{panel.link} →</Link>
              </section>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
