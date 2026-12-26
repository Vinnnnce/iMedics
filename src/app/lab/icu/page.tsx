import { IcuCommand } from "@/components/hospital/icu-command";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("MANAGE_ENCOUNTERS", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hospital workspace</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">ICU command</h1>
        <p className="mt-1 text-sm text-muted-foreground">Central ICU and sub-ICU census, live alerts from your approved rules, and equipment. Decision support only; clinical decisions stay with the treating team.</p>
      </div>
      <IcuCommand />
    </div>
  );
}
