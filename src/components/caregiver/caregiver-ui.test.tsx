import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));

import { ShareManager, type GrantView } from "./share-manager";
import { SCOPE_OPTIONS, scopeLabel } from "@/lib/caregiver/labels";

const grant = (over: Partial<GrantView>): GrantView => ({
  id: "g1", granteeEmail: "carer@example.com", relationship: "Daughter", scopeLabels: ["Radiology"], status: "ACTIVE",
  statusLabel: "Has access", expiresOn: "5 Jan 2027", canRevoke: true, ...over,
});

describe("sharing screen", () => {
  it("shares nothing by default: no section is pre-ticked and sending is disabled", () => {
    const html = renderToString(<ShareManager grants={[]} options={SCOPE_OPTIONS} />);
    expect(html).toContain("Nothing is shared unless you tick it");
    expect(html).not.toMatch(/type="checkbox"[^>]*checked/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*(<[^>]*>)*[^<]*Send invitation/);
  });

  it("offers every shareable section, including prescriptions, by plain names", () => {
    const html = renderToString(<ShareManager grants={[]} options={SCOPE_OPTIONS} />);
    expect(SCOPE_OPTIONS).toHaveLength(13);
    expect(html).toContain("Prescriptions");
    expect(scopeLabel("prescriptions")).toBe("Prescriptions");
  });

  it("lets the patient end live access, but not access that has already ended", () => {
    const html = renderToString(<ShareManager options={SCOPE_OPTIONS} grants={[grant({}), grant({ id: "g2", status: "REVOKED", statusLabel: "Access ended", canRevoke: false })]} />);
    expect(html.match(/End access now/g)).toHaveLength(1);
    expect(html).toMatch(/Until\s*(<!-- -->)?\s*5 Jan 2027/);
  });

  it("tells the patient what a representative can and cannot see", () => {
    const html = renderToString(<ShareManager grants={[]} options={SCOPE_OPTIONS} />);
    expect(html).toContain("never drafts");
    expect(html).toContain("You can end access at any time");
  });
});
