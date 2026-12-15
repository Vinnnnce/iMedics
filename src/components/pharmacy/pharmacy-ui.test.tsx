import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));

import { FulfilmentActions, type ItemView } from "./fulfilment-actions";
import { SendToPharmacy } from "./send-to-pharmacy";

const items: ItemView[] = [
  { id: "i1", drugName: "Amoxicillin", prescribed: 10, dispensed: 4, substitutedWith: null },
  { id: "i2", drugName: "Paracetamol", prescribed: 5, dispensed: 5, substitutedWith: null },
];
const approvers = [{ userId: "u2", name: "Chinedu" }];
// React inserts <!-- --> between adjacent text nodes when rendering on the server; remove it so text can be matched.
const plain = (html: string) => html.replace(/<!-- -->/g, "");
const render = (over: Partial<React.ComponentProps<typeof FulfilmentActions>>) =>
  plain(renderToString(<FulfilmentActions id="f1" status="REQUESTED" alertCount={0} items={items} approvers={approvers} counselled={false} {...over} />));

describe("pharmacist controls follow the request's state", () => {
  it("a new request offers the check and declining, and no dispensing", () => {
    const html = render({ status: "REQUESTED" });
    expect(html).toContain('aria-label="Check this prescription"');
    expect(html).toContain('aria-label="Decline this request"');
    expect(html).not.toContain("Dispense ");
  });
  it("safety alerts must be acknowledged before the check can be confirmed", () => {
    const html = render({ status: "REQUESTED", alertCount: 2 });
    expect(html).toContain("I have reviewed the 2 safety alerts");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(<[^>]*>)*[^<]*Confirm check/);
    expect(render({ status: "REQUESTED", alertCount: 0 })).not.toContain("safety alert");
  });
  it("a checked request offers dispensing only for items with something left, plus a second-pharmacist choice", () => {
    const html = render({ status: "VERIFIED" });
    expect(html).toContain('aria-label="Dispense Amoxicillin"');
    expect(html).not.toContain('aria-label="Dispense Paracetamol"'); // fully dispensed
    expect(html).toContain("6 left to dispense");
    expect(html).toContain("Chinedu");
    expect(html).toContain("Allow a partial fill if stock is short");
  });
  it("after dispensing, counselling and handover appear and declining no longer does", () => {
    const html = render({ status: "DISPENSED", items: items.map((i) => ({ ...i, dispensed: i.prescribed })) });
    expect(html).toContain('aria-label="Record counselling"');
    expect(html).not.toContain('aria-label="Decline this request"');
    expect(html).not.toContain('aria-label="Dispense ');
  });
  it("a partly dispensed request can still dispense and be counselled, but not declined", () => {
    const html = render({ status: "PARTIALLY_DISPENSED" });
    expect(html).toContain('aria-label="Dispense Amoxicillin"');
    expect(html).toContain('aria-label="Record counselling"');
    expect(html).not.toContain('aria-label="Decline this request"');
  });
  it("a declined or cancelled request offers nothing", () => {
    for (const status of ["REJECTED", "CANCELLED"]) expect(render({ status })).not.toContain("<form");
  });
  it("hides everything when printing", () => expect(render({})).toContain("print:hidden"));
});

describe("patient: send a prescription to a pharmacy", () => {
  const sent = [{ id: "s1", pharmacy: "Alpha Pharmacy", status: "REQUESTED", statusLabel: "Sent to the pharmacy", note: null, canCancel: true }];
  it("shows progress, lets the patient withdraw only before the pharmacy starts, and says who can see it", () => {
    const html = plain(renderToString(<SendToPharmacy prescriptionId="p1" pharmacies={[{ id: "ph2", name: "Beta Pharmacy" }]} sent={sent} />));
    expect(html).toContain("Alpha Pharmacy");
    expect(html).toContain("Sent to the pharmacy");
    expect(html).toContain("Withdraw");
    expect(html).toContain("Only the pharmacy you choose can see this prescription");
    const started = renderToString(<SendToPharmacy prescriptionId="p1" pharmacies={[]} sent={[{ ...sent[0], status: "VERIFIED", statusLabel: "Checked by the pharmacist", canCancel: false }]} />);
    expect(started).not.toContain("Withdraw");
  });
  it("cannot be sent until a pharmacy is chosen, and explains when none is left", () => {
    const html = renderToString(<SendToPharmacy prescriptionId="p1" pharmacies={[{ id: "ph2", name: "Beta Pharmacy" }]} sent={[]} />);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(<[^>]*>)*[^<]*Send prescription/);
    expect(renderToString(<SendToPharmacy prescriptionId="p1" pharmacies={[]} sent={[]} />)).toContain("No other verified pharmacy");
  });
});
