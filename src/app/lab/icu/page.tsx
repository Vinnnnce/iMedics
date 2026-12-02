import { IcuCommand } from "@/components/hospital/icu-command";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("MANAGE_ENCOUNTERS", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">ICU command</h1>
        <p className="mt-1 text-sm text-muted-foreground">Central ICU and sub-ICU census, live alerts from your approved rules, and equipment. Decision support only; clinical decisions stay with the treating team.</p>
      </div>
      <IcuCommand />
    </div>
  );
}
