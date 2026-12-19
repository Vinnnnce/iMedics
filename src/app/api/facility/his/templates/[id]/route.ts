import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { withAuth, parseBody, parseId } from "@/lib/api";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { requireHisAccess } from "@/lib/his/access";
import { auditHis } from "@/lib/his/audit";
import { catalogueEntry } from "@/lib/his/catalogue";
import { carryLocks, lockedViolations, parseDefinition } from "@/lib/his/template-schema";
import { assertDepartmentNamesInScope } from "@/lib/organization/department-scope";

const saveSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  description: z.string().max(2000).nullish(),
  departments: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  specialty: z.string().max(80).nullish(),
  changeNote: z.string().max(500).optional(),
  definition: z.unknown(),
});

/** A template may pin the facility letterhead its documents print on. */
async function assertLetterheadAvailable(facilityId: string, letterheadId: string | null | undefined) {
  if (!letterheadId) return;
  const letterhead = await prisma.letterheadProfile.findFirst({ where: { id: letterheadId, facilityId, active: true }, select: { id: true } });
  if (!letterhead) throw badRequest("That letterhead is not available to this facility");
}

async function loadTemplate(facilityId: string, id: string) {
  const template = await prisma.clinicalDocumentTemplate.findFirst({
    where: { id, facilityId },
    include: { versions: { orderBy: { version: "desc" } } },
  });
  if (!template) throw notFound("Template not found");
  return template;
}

// GET /api/facility/his/templates/[id] — a template with its full version history.
export const GET = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_DOCUMENT_TEMPLATES", req);
  const template = await loadTemplate(access.facility.id, parseId((await params).id));
  await assertDepartmentNamesInScope(access.facility.id, access.departmentIds, template.departments);
  return NextResponse.json({ template, source: template.sourceCode ? catalogueEntry(template.sourceCode) ?? null : null });
});

// PUT /api/facility/his/templates/[id] — save the current DRAFT version. Published
// versions are immutable; locked (legally required) content from the source
// catalogue template cannot be removed or made optional.
export const PUT = withAuth<{ id: string }>(null, async (req, { user, params }) => {
  const access = await requireHisAccess(user, "MANAGE_DOCUMENT_TEMPLATES", req);
  const template = await loadTemplate(access.facility.id, parseId((await params).id));
  await assertDepartmentNamesInScope(access.facility.id, access.departmentIds, template.departments);
  const body = await parseBody(req, saveSchema);
  const draft = template.versions[0];
  if (!draft || draft.status !== "DRAFT") throw conflict("Only a draft version can be edited — create a new version first");
  if (template.retiredAt) throw conflict("This template is retired");

  const source = template.sourceCode ? catalogueEntry(template.sourceCode)?.definition ?? null : null;
  const previous = parseDefinition(draft.definition);
  const definition = carryLocks(previous, carryLocks(source, parseDefinition(body.definition)));
  await assertLetterheadAvailable(access.facility.id, definition.output.letterheadId);
  for (const baseline of [source, previous]) {
    if (!baseline) continue;
    const problems = lockedViolations(baseline, definition);
    if (problems.length) throw badRequest(problems.join("; "));
  }

  await prisma.$transaction(async (tx) => {
    const parent = await tx.clinicalDocumentTemplate.updateMany({
      where: { id: template.id, facilityId: access.facility.id, updatedAt: template.updatedAt },
      data: {
        updatedAt: new Date(),
        ...(body.name ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.departments ? { departments: body.departments } : {}),
        ...(body.specialty !== undefined ? { specialty: body.specialty } : {}),
      },
    });
    if (!parent.count) throw conflict("The template changed in the meantime — reload and try again");
    const saved = await tx.clinicalDocumentTemplateVersion.updateMany({
      where: { id: draft.id, status: "DRAFT", updatedAt: draft.updatedAt },
      data: { definition, editedById: user.id, changeNote: body.changeNote ?? draft.changeNote },
    });
    if (!saved.count) throw conflict("This version changed or was submitted — reload and try again");
  });
  await auditHis(access, "HIS_TEMPLATE_DRAFT_SAVED", "ClinicalDocumentTemplate", template.id, req, { details: { version: draft.version } });
  return NextResponse.json({ ok: true, version: draft.version });
});
