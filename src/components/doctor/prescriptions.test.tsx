// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DoctorPrescriptions } from "./prescriptions";

afterEach(cleanup);

it("explains when no patients are available and keeps prescribing actions disabled", () => {
  render(<DoctorPrescriptions patients={[]} />);

  expect(screen.getByText("No patients are available for prescribing yet.")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Run safety checks" }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole("button", { name: "Issue prescription" }) as HTMLButtonElement).disabled).toBe(true);
});

it("offers available patients without showing the empty state", () => {
  render(<DoctorPrescriptions patients={[{ id: "p1", name: "Test Patient" }]} />);

  expect(screen.getByRole("option", { name: "Test Patient" })).toBeTruthy();
  expect(screen.queryByText("No patients are available for prescribing yet.")).toBeNull();
});
