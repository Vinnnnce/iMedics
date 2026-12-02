/**
 * Natural-language inventory questions. Deliberately NOT free-form text-to-SQL: a question is matched to one of a small set of
 * safe, facility-scoped intents. Anything else is answered with the list of supported questions rather than a guess.
 */
export type InventoryIntent =
  | { type: "LOW_STOCK" } | { type: "EXPIRING"; days: number } | { type: "EXPIRED" } | { type: "STOCK_OF"; name: string }
  | { type: "TOP_DISPENSED"; days: number } | { type: "STOCKOUT_RISK" } | { type: "VALUE" } | { type: "UNKNOWN" };

export const SUPPORTED_QUESTIONS = [
  "Which medicines are low in stock?", "What expires in the next 60 days?", "Which batches have expired?", "How much amoxicillin do we have?",
  "What were the most dispensed medicines in the last 30 days?", "Which medicines are at risk of running out?", "What is the total stock value?",
];

const num = (s: string, fallback: number, max = 365) => { const m = s.match(/(\d{1,3})\s*(day|week|month)/); if (!m) return fallback; const n = Number(m[1]) * (m[2] === "week" ? 7 : m[2] === "month" ? 30 : 1); return Math.min(max, Math.max(1, n)); };

export function parseInventoryQuestion(text: string): InventoryIntent {
  const t = text.toLowerCase().replace(/[?!.]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 300) return { type: "UNKNOWN" };
  if (/\b(already )?expired\b|\bpast (their )?expiry\b/.test(t) && !/expir(e|es|ing) (in|within)/.test(t)) return { type: "EXPIRED" };
  if (/expir/.test(t)) return { type: "EXPIRING", days: num(t, 60) };
  if (/(most|top|highest).*(dispens|used|sold)|fast(est)? moving/.test(t)) return { type: "TOP_DISPENSED", days: num(t, 30) };
  if (/run(ning)? out|stock ?out|stockout|shortage/.test(t)) return { type: "STOCKOUT_RISK" };
  if (/low (in )?stock|running low|reorder|below (the )?(minimum|reorder)/.test(t)) return { type: "LOW_STOCK" };
  if (/(total|overall)?.*(stock|inventory) value|worth/.test(t)) return { type: "VALUE" };
  const m = t.match(/(?:how (?:much|many)|stock of|do we have|levels? of|quantity of)\s+(?:of\s+)?(?:the\s+)?([a-z][a-z0-9 \-/]{2,60}?)(?:\s+(?:do we have|are (?:there|left)|in stock|left|remaining))?$/);
  if (m) return { type: "STOCK_OF", name: m[1].trim() };
  return { type: "UNKNOWN" };
}
