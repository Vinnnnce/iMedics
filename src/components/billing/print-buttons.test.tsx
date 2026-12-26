// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintButton as ReceiptPrint } from "./print-button";
import { PrintButton as DocumentPrint } from "@/components/shared/print-button";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("opens the browser print dialog for receipts and clinical documents", () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  render(<><ReceiptPrint /><DocumentPrint /></>);
  fireEvent.click(screen.getByRole("button", { name: "Print or save as PDF" }));
  fireEvent.click(screen.getByRole("button", { name: "Print this page" }));
  expect(print).toHaveBeenCalledTimes(2);
});
