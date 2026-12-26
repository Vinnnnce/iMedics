// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { FacilityDashboardView } from "./facility-dashboard-view";

let search = "facilityId=first";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
vi.mock("./dashboard-view", () => ({
  DashboardView: () => {
    const [scope] = useState(search);
    return <p>{scope}</p>;
  },
}));

afterEach(cleanup);

it("clears the previous dashboard when its facility or period changes", () => {
  const { rerender } = render(<FacilityDashboardView endpoint="/api/facility/analytics/overview" dashboard="overview" initialTitle="Overview" />);
  expect(screen.getByText("facilityId=first")).toBeTruthy();
  search = "facilityId=second";
  rerender(<FacilityDashboardView endpoint="/api/facility/analytics/overview" dashboard="overview" initialTitle="Overview" />);
  expect(screen.queryByText("facilityId=first")).toBeNull();
  expect(screen.getByText("facilityId=second")).toBeTruthy();
});
