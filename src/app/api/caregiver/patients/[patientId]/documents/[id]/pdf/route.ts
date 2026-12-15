import { withAuth, parseId } from "@/lib/api";
import { caregiverDocumentPdf } from "@/lib/caregiver/files";

export const runtime = "nodejs";

// GET /api/caregiver/patients/[patientId]/documents/[id]/pdf — a released document the patient chose to share.
// Not found unless the grant is accepted, unexpired, unrevoked and covers this document's section.
export const GET = withAuth<{ patientId: string; id: string }>(["PATIENT"], async (req, { user, params }) => {
  const p = await params;
  const { bytes, filename } = await caregiverDocumentPdf(user, parseId(p.patientId), parseId(p.id), req);
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
});
