import { Check } from "lucide-react";
import type { ProgressStep } from "@/lib/appointment-progress";
import { cn } from "@/lib/utils";

const DOT: Record<ProgressStep["state"], string> = {
  done: "border-primary bg-primary text-primary-foreground",
  current: "border-primary text-primary",
  todo: "border-border text-muted-foreground",
};

export function ProgressSteps({ steps }: { steps: ProgressStep[] }) {
  return (
    <ol aria-label="Booking progress" className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {steps.map((step, index) => (
        <li key={step.label} aria-current={step.state === "current" ? "step" : undefined} className="flex items-center gap-1.5 text-xs">
          <span aria-hidden="true" className={cn("flex size-4 items-center justify-center rounded-full border text-[10px]", DOT[step.state])}>
            {step.state === "done" ? <Check className="size-3" /> : index + 1}
          </span>
          <span className={step.state === "todo" ? "text-muted-foreground" : "font-medium"}>{step.label}</span>
          <span className="sr-only">{step.state === "done" ? "(done)" : step.state === "current" ? "(next)" : "(to do)"}</span>
        </li>
      ))}
    </ol>
  );
}
