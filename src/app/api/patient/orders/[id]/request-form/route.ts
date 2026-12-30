import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { loadRequestForm, renderRequestFormPdf, requestFormResponse } from "@/lib/investigations/request-form";

export const GET = withAuth<{ id: string }>(["PATIENT"], async (req, { user, params }) => {
  const id = parseId((await params).id);
  const form = await loadRequestForm({ id, patients: { userId: user.id, deletedAt: null } }, "patient");
  const pdf = await renderRequestFormPdf(form);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: form.patientId, action: "INVESTIGATION_REQUEST_FORM_DOWNLOADED", resourceType: "investigation_orders", resourceId: (await params).id, req });
  return requestFormResponse(pdf, form.orderNumber);
});
