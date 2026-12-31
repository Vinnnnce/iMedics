"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, FileText, Loader2, Search, Stethoscope, User, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { PATIENT_HEALTH_LINKS } from "@/lib/navigation";
import { visibleNavigation } from "@/lib/navigation-visibility";
import { MIN_QUERY, MAX_QUERY, type SearchHit, type SearchKind } from "@/lib/search/types";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 250;
const ICONS: Record<SearchKind, LucideIcon> = { doctor: Stethoscope, patient: User, appointment: CalendarDays, page: FileText };
const KIND_LABEL: Record<SearchKind, string> = { doctor: "Doctor", patient: "Patient", appointment: "Appointment", page: "Page" };
const PLACEHOLDER = { PATIENT: "Search doctors, visits, pages", DOCTOR: "Search patients, visits, pages" } as const;

function matchingPages(role: "PATIENT" | "DOCTOR", query: string): SearchHit[] {
  const links = [...visibleNavigation(role, undefined), ...(role === "PATIENT" ? PATIENT_HEALTH_LINKS : [])];
  const unique = [...new Map(links.map((link) => [link.href, link])).values()];
  return unique
    .filter((link) => link.label.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 4)
    .map((link) => ({ kind: "page", id: link.href, title: link.label, href: link.href }));
}

export function GlobalSearch({ role }: { role: "PATIENT" | "DOCTOR" }) {
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<{ for: string; hits: SearchHit[]; failed: boolean }>({ for: "", hits: [], failed: false });
  const [active, setActive] = useState(0);
  const latest = useRef("");
  const trimmed = query.trim();
  const searchable = trimmed.length >= MIN_QUERY;
  const loading = searchable && records.for !== trimmed;
  const results = searchable ? [...(records.for === trimmed ? records.hits : []), ...matchingPages(role, trimmed)] : [];
  const selected = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    latest.current = trimmed;
    if (!searchable) return;
    const timer = window.setTimeout(async () => {
      const response = await apiClient.post<{ results: SearchHit[] }>("/search", { q: trimmed }).catch(() => null);
      // A slower, older request must not overwrite newer results.
      if (latest.current === trimmed) setRecords({ for: trimmed, hits: response?.results ?? [], failed: !response });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [trimmed, searchable]);

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };

  const go = (hit: SearchHit) => {
    change(false);
    router.push(hit.href);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (results.length) setActive((selected + step + results.length) % results.length);
    } else if (event.key === "Enter" && results[selected]) {
      event.preventDefault();
      go(results[selected]);
    }
  };

  const status = !searchable
    ? `Type at least ${MIN_QUERY} characters.`
    : loading ? "Searching…"
    : records.failed ? "Search is unavailable right now. Please try again."
    : results.length === 0 ? "No matches." : `${results.length} result${results.length === 1 ? "" : "s"}.`;

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger
        aria-label="Search"
        className="inline-flex h-10 w-10 items-center justify-center gap-2 rounded-full border border-border bg-background text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:w-60 lg:justify-start lg:px-4"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="hidden truncate lg:inline">{PLACEHOLDER[role]}</span>
      </DialogTrigger>
      <DialogContent className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 content-start overflow-y-auto sm:top-20 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Search</DialogTitle>
          <DialogDescription>{PLACEHOLDER[role]}.</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results[selected] ? `${listId}-${selected}` : undefined}
          aria-label={PLACEHOLDER[role]}
          maxLength={MAX_QUERY}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
          className="h-11"
        />
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          {loading && <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" />}
          {status}
        </p>
        <ul id={listId} role="listbox" aria-label="Search results" className="space-y-1">
          {results.map((hit, index) => {
            const Icon = ICONS[hit.kind];
            return (
              <li
                key={`${hit.kind}-${hit.id}`}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === selected}
                onClick={() => go(hit)}
                onMouseEnter={() => setActive(index)}
                className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2", index === selected && "bg-muted")}
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{hit.title}</span>
                  {hit.subtitle && <span className="block truncate text-xs text-muted-foreground">{hit.subtitle}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{KIND_LABEL[hit.kind]}</span>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
