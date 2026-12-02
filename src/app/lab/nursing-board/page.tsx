import { NursingBoard } from "@/components/hospital/nursing-board";
import { requireHisPage } from "@/lib/his/page";

export default async function Page() {
  await requireHisPage("RECORD_NURSING", ["HOSPITAL"]);
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 md:px-0">
      <div>
        <h1 className="text-2xl font-bold">Nursing assignment board</h1>
        <p className="mt-1 text-sm text-muted-foreground">Who is caring for whom, and staffing prompts measured against your own approved ward policy.</p>
      </div>
      <NursingBoard />
    </div>
  );
}
