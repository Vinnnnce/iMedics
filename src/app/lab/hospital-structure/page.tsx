import { StructureTree } from "@/components/hospital/structure-tree";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("MANAGE_ENCOUNTERS", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Hospital structure</h1>
        <p className="mt-1 text-sm text-muted-foreground">Departments and sub-departments with live ward, bed and staff roll-ups.</p>
      </div>
      <StructureTree />
    </div>
  );
}
