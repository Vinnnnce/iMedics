"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { LANGUAGE_PROFICIENCIES, PROFICIENCY_LABELS, type LanguageProficiency } from "@/lib/discovery/languages";

interface CatalogueLanguage { code: string; name: string; nativeName: string | null }

interface DoctorRow { code: string; proficiency: LanguageProficiency }
interface PatientRow { code: string; rank: number; requiresInterpreter: boolean }

const FIELD = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm";

function useCatalogue() {
  const [languages, setLanguages] = useState<CatalogueLanguage[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiClient.get<{ languages: CatalogueLanguage[] }>("/languages")
      .then((data) => setLanguages(data.languages))
      .catch(() => setError("The language list could not be loaded. Refresh to try again."));
  }, []);
  return { languages, error };
}

/**
 * Doctor consultation languages. Proficiency is self-declared; the interface
 * never labels it verified, and verification is granted only through review.
 */
export function DoctorLanguageSettings() {
  const { languages, error: catalogueError } = useCatalogue();
  const [rows, setRows] = useState<DoctorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiClient.get<{ languages: { languageCode: string; proficiency: LanguageProficiency }[] }>("/doctors/me/languages")
      .then((data) => setRows(data.languages.map((row) => ({ code: row.languageCode, proficiency: row.proficiency }))))
      .catch(() => setError("Your consultation languages could not be loaded."))
      .finally(() => setLoading(false));
  }, []);

  const available = languages.filter((language) => !rows.some((row) => row.code === language.code));

  const save = async () => {
    setSaving(true); setError(null); setSaved(false);
    try {
      await apiClient.put("/doctors/me/languages", { languages: rows.map((row) => ({ code: row.code, proficiency: row.proficiency })) });
      setSaved(true);
    } catch {
      setError("Your changes could not be saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="doctor-languages-heading" className="rounded-xl border border-border bg-card p-5">
      <h2 id="doctor-languages-heading" className="text-lg font-semibold">Languages I consult in</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Add every language you can confidently use in a clinical consultation. Patients can filter by these languages.
        Proficiency is self-declared until independently verified.
      </p>

      {loading ? <p className="mt-4 text-sm text-muted-foreground">Loading your languages…</p> : (
        <div className="mt-4 space-y-2">
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No consultation languages added yet.</p>}
          {rows.map((row, index) => (
            <div key={row.code} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                aria-label={`Language ${index + 1}`}
                value={row.code}
                onChange={(event) => setRows((current) => current.map((item, i) => i === index ? { ...item, code: event.target.value } : item))}
                className={FIELD}
              >
                <option value={row.code}>{languages.find((language) => language.code === row.code)?.name ?? row.code}</option>
                {available.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
              </select>
              <select
                aria-label={`Proficiency for ${languages.find((language) => language.code === row.code)?.name ?? row.code}`}
                value={row.proficiency}
                onChange={(event) => setRows((current) => current.map((item, i) => i === index ? { ...item, proficiency: event.target.value as LanguageProficiency } : item))}
                className={FIELD}
              >
                {LANGUAGE_PROFICIENCIES.map((level) => <option key={level} value={level}>{PROFICIENCY_LABELS[level]}</option>)}
              </select>
              <button
                type="button"
                onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
                aria-label={`Remove ${languages.find((language) => language.code === row.code)?.name ?? row.code}`}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border hover:bg-accent"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}

          {available.length > 0 && (
            <button
              type="button"
              onClick={() => setRows((current) => [...current, { code: available[0].code, proficiency: "PROFESSIONAL" }])}
              className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs font-semibold hover:bg-accent"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add a language
            </button>
          )}
        </div>
      )}

      {(error || catalogueError) && <p role="alert" className="mt-3 text-sm text-red-700">{error ?? catalogueError}</p>}
      {saved && <p role="status" className="mt-3 text-sm text-emerald-700">Consultation languages saved.</p>}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || loading}
        className="mt-4 inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save languages"}
      </button>
    </section>
  );
}

/**
 * Patient consultation languages, in priority order. Interpreter need is a
 * preference only; it does not guarantee an interpreter is available.
 */
export function PatientLanguageSettings() {
  const { languages, error: catalogueError } = useCatalogue();
  const [rows, setRows] = useState<PatientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiClient.get<{ languages: { languageCode: string; rank: number; requiresInterpreter: boolean }[] }>("/patient/languages")
      .then((data) => setRows(data.languages.map((row) => ({ code: row.languageCode, rank: row.rank, requiresInterpreter: row.requiresInterpreter }))))
      .catch(() => setError("Your language preferences could not be loaded."))
      .finally(() => setLoading(false));
  }, []);

  const available = languages.filter((language) => !rows.some((row) => row.code === language.code));
  const move = (index: number, direction: -1 | 1) => {
    setRows((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((row, rank) => ({ ...row, rank }));
    });
  };

  const save = async () => {
    setSaving(true); setError(null); setSaved(false);
    try {
      await apiClient.put("/patient/languages", {
        languages: rows.map((row, rank) => ({ code: row.code, rank, requiresInterpreter: row.requiresInterpreter })),
      });
      setSaved(true);
    } catch {
      setError("Your language preferences could not be saved. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="patient-languages-heading" className="rounded-xl border border-border bg-card p-5">
      <h2 id="patient-languages-heading" className="text-lg font-semibold">My preferred consultation languages</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Your first language is your primary preference. Doctors who consult in these languages are ranked higher when
        you search. This information is private and never shown to providers without your consent.
      </p>

      {loading ? <p className="mt-4 text-sm text-muted-foreground">Loading your preferences…</p> : (
        <div className="mt-4 space-y-2">
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No languages selected yet.</p>}
          {rows.map((row, index) => (
            <div key={row.code} className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center">
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {languages.find((language) => language.code === row.code)?.name ?? row.code}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">{index === 0 ? "Primary" : index === 1 ? "Secondary" : `Preference ${index + 1}`}</span>
                </p>
                <label className="mt-1 inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={row.requiresInterpreter}
                    onChange={(event) => setRows((current) => current.map((item, i) => i === index ? { ...item, requiresInterpreter: event.target.checked } : item))}
                    className="h-4 w-4 rounded border-input"
                  />
                  I may need an interpreter
                </label>
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move language up" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border disabled:opacity-40 hover:bg-accent">
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === rows.length - 1} aria-label="Move language down" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border disabled:opacity-40 hover:bg-accent">
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => setRows((current) => current.filter((_, i) => i !== index))} aria-label="Remove language" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border hover:bg-accent">
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          {available.length > 0 && (
            <select
              aria-label="Add a consultation language"
              value=""
              onChange={(event) => {
                if (!event.target.value) return;
                setRows((current) => [...current, { code: event.target.value, rank: current.length, requiresInterpreter: false }]);
              }}
              className={FIELD}
            >
              <option value="">Add a language…</option>
              {available.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
            </select>
          )}
        </div>
      )}

      {(error || catalogueError) && <p role="alert" className="mt-3 text-sm text-red-700">{error ?? catalogueError}</p>}
      {saved && <p role="status" className="mt-3 text-sm text-emerald-700">Language preferences saved.</p>}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving || loading}
        className="mt-4 inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save preferences"}
      </button>
      <p className="mt-3 text-xs text-muted-foreground">
        Interpreter availability depends on your provider. Requesting an interpreter does not guarantee one, and
        automated translation is not a substitute for qualified medical interpretation.
      </p>
    </section>
  );
}
