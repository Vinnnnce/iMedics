import { z } from "zod";
import { withAuth, parseQuery } from "@/lib/api";
import { loadWorkspace } from "@/lib/workspace/data";
import { extensionAudit } from "@/lib/workspace/extensions";
import { csvCell } from "@/lib/workspace/intelligence";
import { forbidden } from "@/lib/errors";
import { dashboardFilterSchema, filterWorkspaceItems } from "@/lib/workspace/filters";
import { requireAdminPermission } from "@/lib/superadmin/access";
import type { AdminSection } from "@/lib/superadmin/permissions";
const schema = dashboardFilterSchema.safeExtend({
  section: z.enum(["appointments", "results", "payments", "timeline", "operations"]),
});
/** What an administrator needs to export each list; results and appointments are never available to them. */
const ADMIN_SECTION: Partial<Record<z.infer<typeof schema>["section"], AdminSection>> = { payments: "PAYMENTS", timeline: "AUDIT", operations: "USERS" };
export const GET = withAuth(null, async (req, { user }) => {
  const query = parseQuery(req, schema);
  if (user.role === "ADMIN") {
    const section = ADMIN_SECTION[query.section];
    if (!section) throw forbidden();
    await requireAdminPermission(user, section, "EXPORT");
  }
  const data = await loadWorkspace(user);
  const rows = filterWorkspaceItems(data[query.section], query);
  await extensionAudit(user, "DASHBOARD_RECORDS_EXPORTED");
  const csv = [["Title", "Details", "Status", "UTC date", "Case number"], ...rows.map(row => [row.title, row.subtitle, row.status, row.at, row.caseNumber])].map(row => row.map(csvCell).join(",")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="medic1905-${query.section}.csv"`, "X-Content-Type-Options": "nosniff" } });
});
