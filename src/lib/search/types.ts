export type SearchKind = "doctor" | "patient" | "appointment" | "page";

export interface SearchHit {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}

export const MIN_QUERY = 2;
export const MAX_QUERY = 60;
