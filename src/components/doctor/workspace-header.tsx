import { Stethoscope } from "lucide-react";

export function WorkspaceHeader({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <header className="flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-start sm:p-6">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Stethoscope className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Doctor workspace</p>
        <h1 className="mt-1 text-2xl font-bold">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{children}</p>
      </div>
    </header>
  );
}
