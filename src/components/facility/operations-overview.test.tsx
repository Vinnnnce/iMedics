import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const count = () => vi.fn().mockResolvedValue(0);
  return {
    facilityBooking: { count: count(), findMany: vi.fn().mockResolvedValue([]) }, encounter: { count: count() }, bed: { count: count() },
    facilityReferral: { count: count() }, nursingTask: { count: count() }, specimen: { count: count() },
    labOrder: { count: count(), findMany: vi.fn().mockResolvedValue([]) }, labQualityControlRun: { count: count() }, diagnosticReport: { count: count() },
    labEquipment: { count: count() }, prescriptionFulfilment: { count: count(), findMany: vi.fn().mockResolvedValue([]) },
    prescriptionDispense: { count: count() }, pharmacyStockBatch: { count: count() },
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mocks }));
import { OperationsOverview } from "./operations-overview";

beforeEach(() => vi.clearAllMocks());

it("renders hospital operations and scopes its counts to the selected facility", async () => {
  const html = renderToStaticMarkup(await OperationsOverview({
    facilityId: "facility-1", kind: "HOSPITAL",
    permissions: ["MANAGE_BOOKINGS", "MANAGE_ENCOUNTERS", "MANAGE_REFERRALS", "VIEW_ANALYTICS", "VIEW_PATIENT_DOCUMENTS"],
  }));
  expect(html).toContain("Appointment &amp; triage queue");
  expect(html).toContain("Bed occupancy");
  expect(mocks.bed.count).toHaveBeenCalledWith({ where: { facilityId: "facility-1", status: "OCCUPIED" } });
  expect(mocks.facilityReferral.count).toHaveBeenCalledWith({ where: { facilityId: "facility-1", status: "PENDING" } });
});

it("does not query restricted laboratory data without its permission", async () => {
  const html = renderToStaticMarkup(await OperationsOverview({ facilityId: "facility-1", kind: "LABORATORY", permissions: [] }));
  expect(html).toContain("Test order queue");
  expect(html).toContain("Permission required");
  expect(mocks.labOrder.count).not.toHaveBeenCalled();
  expect(mocks.labOrder.findMany).not.toHaveBeenCalled();
  expect(mocks.specimen.count).not.toHaveBeenCalled();
  expect(mocks.labQualityControlRun.count).not.toHaveBeenCalled();
});

it("shows only the facility's permitted worklist entries", async () => {
  mocks.labOrder.findMany.mockResolvedValueOnce([{
    id: "order-1", patient: { firstName: "Sample", lastName: "Patient" },
    panelType: "Blood count", priority: "STAT", status: "ORDERED", items: [],
  }]);
  const html = renderToStaticMarkup(await OperationsOverview({
    facilityId: "facility-1", kind: "LABORATORY", permissions: ["PROCESS_ORDERS"],
  }));
  expect(html).toContain("Sample Patient");
  expect(html).toContain("Blood count");
  expect(mocks.labOrder.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ OR: [{ performingFacilityId: "facility-1" }, { performingFacilityId: null, status: "ORDERED" }] }),
    take: 4,
  }));
});

it("uses the diagnostic and pharmacy workflows instead of laboratory orders", async () => {
  const diagnostic = renderToStaticMarkup(await OperationsOverview({
    facilityId: "facility-1", kind: "DIAGNOSTIC_CENTRE", permissions: ["ENTER_RESULTS"],
  }));
  expect(diagnostic).toContain("Reporting queue");
  expect(mocks.diagnosticReport.count).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ facilityId: "facility-1" }) }));
  const pharmacy = renderToStaticMarkup(await OperationsOverview({
    facilityId: "facility-2", kind: "PHARMACY", permissions: ["REVIEW_MEDICATIONS"],
  }));
  expect(pharmacy).toContain("Prescription fulfilment");
  expect(mocks.prescriptionFulfilment.count).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ facilityId: "facility-2" }) }));
  expect(mocks.labOrder.count).not.toHaveBeenCalled();
});
