export function WorkspaceHeader({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <header className="space-y-3">
      <p className="text-xs text-muted-foreground">Doctor workspace <span aria-hidden="true">/</span> {title}</p>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="rounded-xl border bg-card p-4 text-sm font-medium">{children}</p>
    </header>
  );
}
