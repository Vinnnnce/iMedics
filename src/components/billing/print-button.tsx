"use client";

import { Button } from "@/components/ui/button";

export function PrintButton() {
  return <Button type="button" variant="outline" className="rounded-xl print:hidden" onClick={() => window.print()}>Print or save as PDF</Button>;
}
