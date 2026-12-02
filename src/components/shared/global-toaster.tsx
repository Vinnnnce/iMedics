"use client";
import { Toaster } from "sonner";
export function GlobalToaster() {
  return <Toaster theme="light" position="top-right" richColors closeButton
    toastOptions={{ className: "border-border bg-card text-card-foreground" }} />;
}
