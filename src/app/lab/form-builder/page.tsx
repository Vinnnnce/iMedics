import Link from "next/link";
import { FilePlus2, Layers, ShieldCheck } from "lucide-react";
import { CatalogueBrowser } from "@/components/his/catalogue-browser";
import { CustomTemplateButton } from "@/components/his/custom-template-button";
import { requireHisPage } from "@/lib/his/page";
import { CATALOGUE_GROUPS, catalogue, groupAllowedForKind, groupTitle } from "@/lib/his/catalogue";
import { FIELD_TYPES } from "@/lib/his/template-schema";
import { prisma } from "@/lib/prisma";
import { formatClinicDateTime } from "@/lib/format";

const FIELD_LABEL: Record<string, string> = {
  text: "Short text", textarea: "Long text", number: "Number", email: "Email", tel: "Telephone",
  date: "Date", time: "Time", datetime: "Date & time", select: "Dropdown", multiselect: "Multi-select",
  radio: "Radio buttons", checkbox: "Checkbox", toggle: "Toggle", table: "Dynamic table",
  signature: "Signature", initials: "Initials", image: "Image upload", attachment: "File upload",
  patient: "Patient lookup", diagnosis: "Diagnosis", vitals: "Vital signs", score: "Scoring system",
  calculated: "Calculated field", lookup: "Data lookup",
};

const STATUS_TONE: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  IN_REVIEW: "bg-amber-100 text-amber-800",
  APPROVED: "bg-sky-100 text-sky-800",
  PUBLISHED: "bg-emerald-100 text-emerald-800",
  RETIRED: "bg-slate-100 text-slate-500",
};

// Dynamic medical form builder: the visual editor, template library and
// approval workflow all operate on the hospital's existing versioned
// ClinicalDocumentTemplate records, so completed forms land in the patient's
// Electronic Case File through the normal document workflow.
export default async function FormBuilderPage() {
  const { facility, kind, can } = await requireHisPage("MANAGE_DOCUMENT_TEMPLATES");
  const templates = await prisma.clinicalDocumentTemplate.findMany({
    where: { facilityId: facility.id },
    orderBy: [{ groupCode: "asc" }, { updatedAt: "desc" }],
    select: {
      id: true, name: true, groupCode: true, sourceCode: true, retiredAt: true, publishedVersion: true, updatedAt: true,
      versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, status: true, definition: true } },
    },
  });
  const adopted = new Map(templates.filter((t) => t.sourceCode).map((t) => [t.sourceCode!, t.id]));
  const groups = CATALOGUE_GROUPS.filter((g) => groupAllowedForKind(g.code, kind)).map((g) => ({
    code: g.code,
    title: g.title,
    items: catalogue().filter((e) => e.groupCode === g.code).map((e) => ({ code: e.code, name: e.name, adoptedId: adopted.get(e.code) ?? null })),
  }));
  const canManage = can("MANAGE_DOCUMENT_TEMPLATES");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 md:px-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Form builder</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Design clinical and administrative forms visually, assign them to departments, and publish a new
            version without ever changing records that were already completed.
          </p>
        </div>
        {canManage && <CustomTemplateButton groups={[...groups.map((g) => g.code), "CUSTOM"]} />}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <Layers className="h-5 w-5 text-primary" aria-hidden />
          <p className="mt-2 text-sm font-semibold">{FIELD_TYPES.length} field types</p>
          <p className="mt-1 text-xs text-muted-foreground">Basic, clinical and advanced components — drag them from the palette into any section.</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
          <p className="mt-2 text-sm font-semibold">Versioned and approved</p>
          <p className="mt-1 text-xs text-muted-foreground">Draft → review → approved → published. Completed forms keep the exact version they were written against.</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <FilePlus2 className="h-5 w-5 text-primary" aria-hidden />
          <p className="mt-2 text-sm font-semibold">Case file integration</p>
          <p className="mt-1 text-xs text-muted-foreground">Every completed form is saved to the patient&apos;s central record and can be printed or exported as PDF.</p>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Your forms</h2>
          <Link href="/lab/clinical-documents" className="text-xs text-primary hover:underline">Completed documents</Link>
        </div>
        {templates.length === 0 ? (
          <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
            No forms yet. Create a blank form or adopt a template from the catalogue below.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="p-3">Form</th>
                  <th className="p-3">Group</th>
                  <th className="p-3">Latest version</th>
                  <th className="p-3">Sections / fields</th>
                  <th className="p-3">Updated</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {templates.map((t) => {
                  const latest = t.versions[0];
                  const definition = (latest?.definition ?? {}) as { sections?: { fields?: unknown[] }[] };
                  const sections = definition.sections?.length ?? 0;
                  const fields = definition.sections?.reduce((sum, s) => sum + (s.fields?.length ?? 0), 0) ?? 0;
                  const status = latest?.status ?? "DRAFT";
                  return (
                    <tr key={t.id} className="border-t align-top">
                      <td className="p-3">
                        <Link href={`/lab/clinical-documents/templates/${t.id}`} className="font-medium hover:underline">{t.name}</Link>
                        {t.retiredAt && <span className="ml-2 text-xs text-muted-foreground">retired</span>}
                      </td>
                      <td className="p-3 text-xs">{t.groupCode} · {groupTitle(t.groupCode)}</td>
                      <td className="p-3 text-xs">
                        v{latest?.version ?? 1}
                        <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_TONE[status] ?? ""}`}>{status}</span>
                        {t.publishedVersion ? <div className="text-muted-foreground">published v{t.publishedVersion}</div> : null}
                      </td>
                      <td className="p-3 text-xs">{sections} / {fields}</td>
                      <td className="p-3 text-xs text-muted-foreground">{formatClinicDateTime(t.updatedAt)}</td>
                      <td className="p-3 text-right">
                        <Link href={`/lab/clinical-documents/templates/${t.id}`} className="text-xs text-primary hover:underline">Open builder</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Component library</h2>
        <div className="grid gap-2 rounded-xl border bg-card p-4 text-xs sm:grid-cols-3 lg:grid-cols-4">
          {FIELD_TYPES.map((type) => (
            <div key={type} className="flex items-center gap-2 rounded-lg border bg-background px-2 py-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
              {FIELD_LABEL[type] ?? type}
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Advanced components include AND/OR conditional sections, dependent dropdowns, repeating sections,
          dynamic tables, scoring systems and formula-based calculated fields.
        </p>
      </section>

      {canManage && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Approved template gallery</h2>
          <p className="text-xs text-muted-foreground">Adopt a hospital-grade starting point, then tailor it to your department.</p>
          <CatalogueBrowser groups={groups} canManage={canManage} />
        </section>
      )}
    </div>
  );
}
