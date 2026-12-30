import { withAuth, parseId } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { requireDoctorOrderAccess } from "@/lib/investigations/access";
import { loadRequestForm, renderRequestFormPdf, requestFormResponse } from "@/lib/investigations/request-form";

export const GET = withAuth<{ id: string }>(["DOCTOR"], async (req, { user, params }) => {
  const order = await requireDoctorOrderAccess(user, parseId((await params).id));
  const form = await loadRequestForm({ id: order.id }, "clinician");
  const pdf = await renderRequestFormPdf(form);
  await writeAudit({ userId: user.id, actorRole: user.role, patientId: form.patientId, action: "INVESTIGATION_REQUEST_FORM_DOWNLOADED", resourceType: "investigation_orders", resourceId: (await params).id, req });
  return requestFormResponse(pdf, form.orderNumber);
});
